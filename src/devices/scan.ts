// Scan flow: chooser-request settings, the two-page scanner wizard state,
// and the demo scan that surfaces peripherals progressively.
import { computed, ref, shallowRef } from 'vue';
import { chooserOptions, key, reason, type Device } from '../bluetooth.ts';
import { adapter, demo, demoAdapter } from '../adapter.ts';
import { store } from '../stores/persistence.ts';
import { run } from '../stores/error.ts';
import { log } from '../stores/activity.ts';
import { connect, useSessions } from './sessions.ts';
import { nameOf, listDevices } from './directory.ts';

const scanStored = store.getJson<Partial<{ filter: string; extra: string; standard: boolean }>>(`${key}.scan`);
export const filter = ref(scanStored?.filter ?? '');
export const extra = ref(scanStored?.extra ?? (demo ? 'a8a00001-27a3-4e0d-9225-6bb821b00100' : ''));
export const standard = ref(scanStored?.standard ?? true);
export const scanPage = ref(0);
export const scanning = ref(false);
export const selecting = ref(false);
export const hits = shallowRef<Device[]>([]);
const scanController = shallowRef<AbortController | null>(null);

export const requestError = computed(() => {
  try { chooserOptions({ filter: filter.value, extra: extra.value, standard: standard.value }); return ''; }
  catch (cause) { return reason(cause); }
});
export const options = computed(() => {
  try { return chooserOptions({ filter: filter.value, extra: extra.value, standard: standard.value }); }
  catch { return null; }
});

function persistScan() { store.setJson(`${key}.scan`, { filter: filter.value, extra: extra.value, standard: standard.value }); }
export function stopScan() { scanController.value?.abort(); scanController.value = null; scanning.value = false; }

export function scanNext() { persistScan(); scanPage.value = 1; if (demo) startDemoScan(); }
function startDemoScan() {
  const opts = options.value;
  if (!opts) return;
  hits.value = [];
  scanning.value = true;
  const controller = new AbortController();
  scanController.value = controller;
  demoAdapter?.scan(device => { hits.value = [...hits.value, device]; }, () => { scanning.value = false; scanController.value = null; }, opts, controller.signal);
}

export function scan() {
  const opts = options.value;
  const api = adapter;
  if (!opts || !api) return;
  if (demo) {
    if (scanning.value) { stopScan(); return; }
    startDemoScan();
    return;
  }
  return run('Choose/connect', async () => {
    selecting.value = true;
    try {
      // No await before calling requestDevice: browsers require user activation.
      const selected = await api.requestDevice(opts);
      log(`Chooser selected ${nameOf(selected)}.`);
      await connect(selected);
      location.hash = `#/device/${encodeURIComponent(selected.id)}`;
    } finally {
      selecting.value = false;
      try { await listDevices(); }
      catch (cause) { log(`List permitted devices: ${reason(cause)}`); }
    }
  });
}

export function pickById(id: string) {
  const target = hits.value.find(hit => hit.id === id);
  if (!target) return;
  const opts = options.value;
  if (!opts) return;
  stopScan();
  return run('Choose/connect', async () => {
    selecting.value = true;
    try {
      demoAdapter?.grant(target, opts);
      log(`Scan selected ${nameOf(target)}.`);
      await connect(target);
      hits.value = [];
      location.hash = `#/device/${encodeURIComponent(target.id)}`;
    } finally {
      selecting.value = false;
      try { await listDevices(); }
      catch (cause) { log(`List permitted devices: ${reason(cause)}`); }
    }
  });
}

export function useScan() { return { filter, extra, standard, scanPage, scanning, selecting, hits }; }
