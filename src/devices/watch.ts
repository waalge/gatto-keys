// Advertisement watching: one device at a time, app-wide.
import { ref, shallowRef } from 'vue';
import { describe, hex, type Device } from '../bluetooth.ts';
import { run } from '../stores/error.ts';
import { log } from '../stores/activity.ts';
import { nameOf } from './directory.ts';

const watching = shallowRef<AbortController | null>(null);
export const watched = shallowRef<Device | null>(null);
const advertisement = ref('');

export function stopWatch() { watching.value?.abort(); watching.value = null; watched.value = null; }
export function watchAdvertisements(target: Device) {
  if (!target.watchAdvertisements) return;
  if (watched.value === target) { stopWatch(); advertisement.value = ''; return; }
  stopWatch();
  return run('Watch advertisements', async () => {
    const controller = new AbortController();
    watching.value = controller;
    watched.value = target;
    const receive = (raw: Event) => {
      const event = raw as BluetoothAdvertisingEvent;
      advertisement.value = JSON.stringify({
        name: event.name, rssi: event.rssi, txPower: event.txPower, appearance: event.appearance,
        serviceUUIDs: Array.from(event.uuids ?? [], value => describe(value, 'service')),
        serviceData: Array.from(event.serviceData ?? [], ([uuid, bytes]) => [describe(uuid, 'service'), hex(bytes)]),
        manufacturerData: Array.from(event.manufacturerData ?? [], ([id, bytes]) => [`0x${id.toString(16).padStart(4, '0')}`, hex(bytes)]),
      }, null, 2);
      log(`Advertisement from ${nameOf(target)}.`);
    };
    target.addEventListener('advertisementreceived', receive, { signal: controller.signal });
    try { await target.watchAdvertisements?.({ signal: controller.signal }); }
    catch (cause) { if (!controller.signal.aborted) { stopWatch(); throw cause; } }
  });
}
export function useWatch() { return { watched, advertisement }; }
