// A chooser request is always initiated directly by a user gesture.
import { ref, shallowRef } from 'vue';
import { chooserOptions, type Device } from '../bluetooth.ts';
import { adapter, demo, demoAdapter } from '../adapter.ts';
import { run } from '../stores/error.ts';
import { beginActivity, deviceDetails, errorDetails } from '../stores/activity.ts';
import { retainDevice } from './directory.ts';
import { connect, inspect, useSessions } from './sessions.ts';

export const selecting = ref(false);
export const demoChoices = shallowRef<Device[] | null>(null);
let resolveDemo: ((device: Device | null) => void) | null = null;
export function chooseDemo(device: Device | null) { demoChoices.value = null; resolveDemo?.(device); resolveDemo = null; }
export const accessMessage = ref('');

export function choose(filter = '', additional = '', accessId?: string) {
  if (!adapter || selecting.value) return;
  let options: RequestDeviceOptions;
  try { options = chooserOptions({ filter: accessId ? '' : filter, extra: additional, standard: true }); }
  catch (cause) { void run('Chooser options', async () => { throw cause; }); return; }
  selecting.value = true;
  accessMessage.value = '';
  const finish = beginActivity('Browser chooser', { request: {
    ...('filters' in options ? { filters: options.filters.map(item => ({ services: (item.services ?? []).map(String) })) } : { acceptAllDevices: true }),
    optionalServices: (options.optionalServices ?? []).map(String),
  } });
  // Crucially, requestDevice is invoked before any await or asynchronous work.
  let request: Promise<Device | null>;
  try {
    request = demo
      ? new Promise(resolve => { resolveDemo = resolve; demoChoices.value = demoAdapter?.candidates(options) ?? []; })
      : adapter.requestDevice(options);
  } catch (cause) { request = Promise.reject(cause); }
  void run('Choose device', async () => {
    try {
      let selected: Device | null;
      try { selected = await request; }
      catch (cause) {
        if (cause instanceof Error && cause.name === 'NotFoundError') { finish('interrupted'); return; }
        finish('failed', errorDetails(cause)); throw cause;
      }
      if (!selected) { finish('interrupted'); return; }
      if (demo) demoAdapter?.grant(selected, options);
      finish('completed', deviceDetails(selected));
      retainDevice(selected);
      if (accessId) {
        if (selected.id !== accessId) {
          accessMessage.value = 'A different device was selected. The browser request applied to that selection, not this device.';
          return;
        }
        accessMessage.value = 'Access requested for this device. Discovery may still be incomplete.';
        const runtime = useSessions().runtimes.get(accessId);
        if (runtime?.state === 'connected') await inspect(runtime);
        else await connect(selected, 'chooser');
      } else {
        location.hash = `#/device/${encodeURIComponent(selected.id)}`;
        await connect(selected, 'chooser');
      }
    } finally { selecting.value = false; }
  });
}
