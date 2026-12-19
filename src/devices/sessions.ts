// GATT sessions: one Runtime per device id, multiple simultaneous links.
import { computed, markRaw, reactive, ref } from 'vue';
import { DeviceSession, properties, type Characteristic, type Device } from '../bluetooth.ts';
import { labels, type Runtime } from '../runtime.ts';
import { route } from '../route.ts';
import { run } from '../stores/error.ts';
import { beginActivity, deviceDetails, errorDetails, log, type DiagnosticDetails } from '../stores/activity.ts';
import { toast } from '../stores/toast.ts';
import { nameOf, upsertCache, rememberChoice, clearSaved, listDevices, noteConnected, useDeviceDirectory, selectedDevice } from './directory.ts';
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
    if (next !== 'idle') log(`${labels[next]} ${nameOf(session.device ?? target)}`, { ...deviceDetails(session.device ?? target), state: next });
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

export async function connect(target: Device, source: 'chooser' | 'demo scan' | 'manual' | 'auto reconnect') {
  const finish = beginActivity('Connect GATT', { ...deviceDetails(target), source, hasGatt: !!target.gatt });
  const runtime = runtimeFor(target);
  try {
    upsertCache(target);
    rememberChoice(target.id);
    await runtime.session.connect(target);
    finish(runtime.state === 'connected' ? 'completed' : 'interrupted', { state: runtime.state });
  } catch (cause) {
    finish('failed', { ...errorDetails(cause), state: runtime.state });
    throw cause;
  }
  if (runtime.state === 'connected') await inspect(runtime);
}

export function disconnect(runtime: Runtime) {
  log('Disconnect requested.', deviceDetails(runtime.session.device));
  runtime.session.disconnect();
}

export function gattRun(runtime: Runtime) {
  return (context: string, fn: () => Promise<DiagnosticDetails | void>, details?: DiagnosticDetails) => run(context, async () => {
    const finish = beginActivity(context, { ...deviceDetails(runtime.session.device), ...details });
    if (runtime.gattBusy || runtime.state !== 'connected') {
      finish('blocked', { busy: runtime.gattBusy, state: runtime.state });
      throw new Error('Wait for an active, idle GATT connection.');
    }
    runtime.gattBusy = true;
    try {
      const result = await fn();
      finish(runtime.state === 'connected' ? 'completed' : 'interrupted', { ...result, state: runtime.state });
    } catch (cause) {
      finish('failed', { ...errorDetails(cause), state: runtime.state });
      throw cause;
    } finally {
      runtime.gattBusy = false;
    }
  });
}
export function subscribeOf(runtime: Runtime) {
  return (target: Characteristic, listener: EventListener, details: DiagnosticDetails) => {
    const device = deviceDetails(runtime.session.device);
    let received = false;
    return runtime.session.subscribe(target, event => {
      if (!received && target.value) {
        log('First GATT subscription update received.', { ...device, ...details, byteCount: target.value.byteLength });
        received = true;
      }
      listener(event);
    });
  };
}
export function adjustSubscriptions(runtime: Runtime, delta: number) { runtime.subscriptions = Math.max(0, runtime.subscriptions + delta); }

export function inspect(runtime: Runtime) {
  return gattRun(runtime)('Discover GATT', async (): Promise<DiagnosticDetails> => {
    if (runtime.subscriptions) throw new Error('Stop subscriptions before rediscovering.');
    runtime.tree = [];
    runtime.gattStatus = 'Discovering accessible services…';
    try {
      const result = await runtime.session.inspect();
      if (result === null) return { applied: false };
      runtime.tree = markRaw(result);
      runtime.gattStatus = result.length ? '' : 'No accessible primary services. Check grants and firmware.';
      return {
        applied: true,
        serviceCount: result.length,
        services: result.map(({ service, characteristics, error }) => ({
          uuid: service.uuid, error: error ?? null,
          characteristics: characteristics.map(({ characteristic, descriptors, error: descriptorError }) => ({
            uuid: characteristic.uuid, properties: properties.filter(prop => characteristic.properties[prop]),
            descriptors: descriptors.map(descriptor => descriptor.uuid), error: descriptorError ?? null,
          })),
        })),
      };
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
      if (selectedDevice.value?.id === target.id) selectedDevice.value = null;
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
