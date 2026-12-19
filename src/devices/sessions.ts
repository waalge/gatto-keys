// GATT sessions: one Runtime per device id, multiple simultaneous links.
import { computed, markRaw, reactive, ref } from 'vue';
import { DeviceSession, type Characteristic, type Device } from '../bluetooth.ts';
import { labels, type Runtime } from '../runtime.ts';
import { route } from '../route.ts';
import { run } from '../stores/error.ts';
import { log } from '../stores/activity.ts';
import { toast } from '../stores/toast.ts';
import { nameOf, upsertCache, rememberChoice, clearSaved, listDevices, noteConnected, useDeviceDirectory } from './directory.ts';
import { watched, stopWatch } from './watch.ts';
import { treeHasUuid } from './tree.ts';

const runtimes = reactive(new Map<string, Runtime>());
const managing = ref(false);

export const currentIds = computed(() => [...runtimes.entries()]
  .filter(([, runtime]) => ['connecting', 'connected'].includes(runtime.state))
  .map(([id]) => id));

export function runtimeFor(target: Device): Runtime {
  const existing = runtimes.get(target.id);
  if (existing) return existing;
  // markRaw: the session is a class with #private fields — a reactive proxy
  // would fail its brand checks ("object is not the right class").
  const session = markRaw(new DeviceSession(next => {
    // Write state through the reactive view, never the raw runtime:
    // raw mutations do not trigger effects.
    const view = runtimes.get(target.id);
    if (!view) return;
    if (next === 'connected') noteConnected(target.id);
    view.state = next;
    view.busy = session.busy;
    if (next !== 'idle') log(`${labels[next]} ${nameOf(target)}`);
    if (next !== 'connected') {
      if (watched.value?.id === target.id) stopWatch();
      view.tree = [];
      view.gattStatus = 'Connect to inspect.';
      view.subscriptions = 0;
    }
  }));
  runtimes.set(target.id, { session, state: 'idle', busy: false, gattBusy: false, tree: [], gattStatus: 'Connect to inspect.', subscriptions: 0 });
  return runtimes.get(target.id)!;
}

export async function connect(target: Device) {
  upsertCache(target);
  const runtime = runtimeFor(target);
  rememberChoice(target.id);
  await runtime.session.connect(target);
  if (runtime.state === 'connected') await inspect(runtime);
}

export function gattRun(runtime: Runtime) {
  return (context: string, fn: () => Promise<void>) => run(context, async () => {
    if (runtime.gattBusy || runtime.state !== 'connected') throw new Error('Wait for an active, idle GATT connection.');
    runtime.gattBusy = true;
    try { await fn(); } finally { runtime.gattBusy = false; }
  });
}
export function subscribeOf(runtime: Runtime) { return (target: Characteristic, listener: EventListener) => runtime.session.subscribe(target, listener); }
export function adjustSubscriptions(runtime: Runtime, delta: number) { runtime.subscriptions = Math.max(0, runtime.subscriptions + delta); }

export function inspect(runtime: Runtime) {
  return gattRun(runtime)('Discover GATT', async () => {
    if (runtime.subscriptions) throw new Error('Stop subscriptions before rediscovering.');
    runtime.tree = [];
    runtime.gattStatus = 'Discovering accessible services…';
    try {
      const result = await runtime.session.inspect();
      if (result === null) return;
      runtime.tree = markRaw(result);
      runtime.gattStatus = result.length ? '' : 'No accessible primary services. Check grants and firmware.';
      log(result.length ? `${result.length} accessible primary service(s).` : runtime.gattStatus);
    } catch (cause) {
      runtime.gattStatus = 'Discovery failed. See the notification or activity log for details.';
      throw cause;
    }
  });
}

export function revoke(target: Device) {
  return run('Revoke browser grant', async () => {
    managing.value = true;
    try {
      runtimes.get(target.id)?.session.disconnect();
      await target.forget?.();
      if (useDeviceDirectory().saved.value === target.id) clearSaved();
      log(`Revoked ${nameOf(target)}.`);
      toast(`Forgot ${nameOf(target)}.`);
    } finally {
      managing.value = false;
      await listDevices();
      if (route.value === target.id) location.hash = '#/';
    }
  });
}

export function disconnectAll() { for (const runtime of runtimes.values()) runtime.session.disconnect(); }

export function nameById(id: string) {
  const { devices, cache } = useDeviceDirectory();
  const target = devices.value.find(entry => entry.id === id) ?? runtimes.get(id)?.session.device ?? cache.value.find(entry => entry.id === id);
  return target ? nameOf(target) : 'Unknown device';
}

export function linkedDevice(value: string) {
  for (const [id, runtime] of runtimes) {
    if (runtime.state !== 'connected') continue;
    if (treeHasUuid(runtime.tree, value)) return id;
  }
  return null;
}

export function useSessions() { return { runtimes, managing }; }
