// Scan flow: chooser-request settings, the two-page scanner wizard state,
// and the demo scan that surfaces peripherals progressively.
import { computed, ref, shallowRef } from 'vue';
import { chooserOptions, key, reason, type Device } from '../bluetooth.ts';
import { adapter, demo, demoAdapter } from '../adapter.ts';
import { store } from '../stores/persistence.ts';
import { run } from '../stores/error.ts';
import { beginActivity, deviceDetails, errorDetails, log } from '../stores/activity.ts';
import { runtimeFor } from './sessions.ts';
import { nameOf, listDevices, upsertCache, selectedDevice } from './directory.ts';

const scanStored = store.getJson<Partial<{ filter: string; extra: string; standard: boolean }>>(`${key}.scan`);
export const filter = ref(scanStored?.filter ?? '');
export const extra = ref(scanStored?.extra ?? (demo ? 'a8a00001-27a3-4e0d-9225-6bb821b00100' : ''));
export const standard = ref(scanStored?.standard ?? true);
export const scanPage = ref(0);
export const scanning = ref(false);
export const selecting = ref(false);
export const hits = shallowRef<Device[]>([]);
// Kept in memory while the user returns to the chooser for additional access.
export const accessReturn = ref<{ id: string; name: string; selectedId?: string } | null>(null);
export function requestServiceAccess(id: string, name: string, services: string[]) {
  extra.value = [...new Set([...extra.value.split(/[\s,]+/).filter(Boolean), ...services])].join(', ');
  filter.value = '';
  accessReturn.value = { id, name };
  location.hash = '#/scan';
}
function openWizard(selected: Device) {
  if (accessReturn.value) accessReturn.value = { ...accessReturn.value, selectedId: selected.id };
  location.hash = `#/wizard/${encodeURIComponent(selected.id)}`;
}
const scanController = shallowRef<AbortController | null>(null);
let finishDemoScan: ReturnType<typeof beginActivity> | undefined;

export const requestError = computed(() => {
  try { chooserOptions({ filter: filter.value, extra: extra.value, standard: standard.value }); return ''; }
  catch (cause) { return reason(cause); }
});
export const options = computed(() => {
  try { return chooserOptions({ filter: filter.value, extra: extra.value, standard: standard.value }); }
  catch { return null; }
});

function persistScan() { store.setJson(`${key}.scan`, { filter: filter.value, extra: extra.value, standard: standard.value }); }
function chooserDetails(opts: RequestDeviceOptions) {
  return {
    allStandardServicesRequested: standard.value,
    request: {
      ...('filters' in opts
        ? { filters: opts.filters.map(filter => ({ services: (filter.services ?? []).map(String) })) }
        : { acceptAllDevices: true }),
      optionalServices: (opts.optionalServices ?? []).map(String),
    },
  };
}
export function stopScan() {
  scanController.value?.abort();
  finishDemoScan?.('interrupted', { results: hits.value.length });
  finishDemoScan = undefined;
  scanController.value = null;
  scanning.value = false;
}

export function scanNext() {
  persistScan();
  scanPage.value = 1;
  if (demo) startDemoScan();
  else if (options.value) log('Scan settings confirmed.', { adapterPresent: !!adapter, ...chooserDetails(options.value) });
}
function startDemoScan() {
  const opts = options.value;
  if (!opts) return;
  hits.value = [];
  scanning.value = true;
  const controller = new AbortController();
  scanController.value = controller;
  finishDemoScan = beginActivity('Demo scan', chooserDetails(opts));
  demoAdapter?.scan(device => {
    hits.value = [...hits.value, device];
    log('Demo scan found a device.', deviceDetails(device));
  }, () => {
    finishDemoScan?.('completed', { results: hits.value.length });
    finishDemoScan = undefined;
    scanning.value = false;
    scanController.value = null;
  }, opts, controller.signal);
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
      const finish = beginActivity('Browser chooser', chooserDetails(opts));
      let selected: Device;
      try {
        // No await before calling requestDevice: browsers require user activation.
        selected = await api.requestDevice(opts);
        finish('completed', deviceDetails(selected));
      } catch (cause) {
        // The browser doesn't expose which unselected devices were shown.
        finish('failed', errorDetails(cause));
        throw cause;
      }
      selectedDevice.value = selected;
      upsertCache(selected);
      runtimeFor(selected);
      openWizard(selected);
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
      log(`Demo scan selected ${nameOf(target)}.`, deviceDetails(target));
      selectedDevice.value = target;
      upsertCache(target);
      runtimeFor(target);
      hits.value = [];
      openWizard(target);
    } finally {
      selecting.value = false;
      try { await listDevices(); }
      catch (cause) { log(`List permitted devices: ${reason(cause)}`); }
    }
  });
}

export function useScan() { return { filter, extra, standard, scanPage, scanning, selecting, hits }; }
