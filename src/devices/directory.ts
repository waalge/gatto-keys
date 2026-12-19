// Device directory: what the browser remembers — granted devices,
// pretty names, the saved choice, and the best-effort cache that
// survives getDevices() gaps.
import { ref, shallowRef } from 'vue';
import { key, type Device } from '../bluetooth.ts';
import { adapter } from '../adapter.ts';
import { store } from '../stores/persistence.ts';
import { beginActivity, errorDetails } from '../stores/activity.ts';
import { createKnownServices } from './known-services.ts';

// Separate from grants, discovery, and the capped device cache. Forgetting a
// browser grant does not erase these local associations; callers can clear them.
export const knownServices = createKnownServices(store);

export interface CacheEntry { id: string; name?: string; lastConnected?: number }

const devices = shallowRef<Device[]>([]);
// Retain the chooser result even in browsers without getDevices().
export const selectedDevice = shallowRef<Device | null>(null);
const selectedHandles = new Map<string, Device>();
export function retainDevice(device: Device) {
  selectedHandles.set(device.id, device);
  selectedDevice.value = device;
  devices.value = [...devices.value.filter(item => item.id !== device.id), device];
  upsertCache(device);
}
export function forgetHandle(id: string) {
  selectedHandles.delete(id);
  devices.value = devices.value.filter(item => item.id !== id);
  if (selectedDevice.value?.id === id) selectedDevice.value = null;
}
const cache = shallowRef<CacheEntry[]>(readCache());
// Last-linked stamps drive the default device ordering; cache rows persist them.
export const lastConnected = ref<Record<string, number>>(
  Object.fromEntries(cache.value.filter(entry => typeof entry.lastConnected === 'number').map(entry => [entry.id, entry.lastConnected as number])));
const names = ref<Record<string, string>>(store.getJson<Record<string, string>>(`${key}.names`) ?? {});
const saved = ref(store.get(key));
const auto = ref(store.get(`${key}.auto`) === 'yes');
let listRequest = 0;

function readCache(): CacheEntry[] {
  // getJson only guarantees an object shape; validate entries before use.
  const parsed = store.getJson<CacheEntry[]>(`${key}.cache`);
  return Array.isArray(parsed)
    ? parsed.filter(entry => typeof entry?.id === 'string' && (entry.lastConnected === undefined || typeof entry.lastConnected === 'number'))
    : [];
}
export function upsertCache(target: Device) {
  const previous = cache.value.find(entry => entry.id === target.id);
  cache.value = [{ id: target.id, name: target.name, lastConnected: previous?.lastConnected }, ...cache.value.filter(entry => entry.id !== target.id)].slice(0, 20);
  store.setJson(`${key}.cache`, cache.value);
}
export function noteConnected(id: string) {
  const stamp = Date.now();
  lastConnected.value[id] = stamp;
  const entry = cache.value.find(item => item.id === id);
  if (entry) { entry.lastConnected = stamp; store.setJson(`${key}.cache`, cache.value); }
}
export function nameOf(target: { id: string; name?: string }) { return names.value[target.id] || target.name || 'Unnamed device'; }
export function rename(target: Device, value: string) {
  const name = value.trim();
  if (name) names.value[target.id] = name;
  else delete names.value[target.id];
  store.setJson(`${key}.names`, names.value);
}
export function rememberChoice(id: string) { saved.value = id; store.set(key, id); }
export function clearSaved() { saved.value = null; store.remove(key); }
export function toggleAuto() { auto.value ? store.set(`${key}.auto`, 'yes') : store.remove(`${key}.auto`); }
export async function listDevices() {
  const ticket = ++listRequest;
  let list: Device[] = [];
  if (adapter?.getDevices) {
    const finish = beginActivity('List browser-granted devices');
    try {
      list = await adapter.getDevices();
      finish('completed', { count: list.length });
    } catch (cause) {
      finish('failed', errorDetails(cause));
      throw cause;
    }
  }
  if (ticket === listRequest) {
    const merged = new Map(list.map(item => [item.id, item]));
    for (const [id, item] of selectedHandles) merged.set(id, item);
    devices.value = [...merged.values()];
    for (const item of list) upsertCache(item);
  }
}
export function useDeviceDirectory() { return { devices, cache, names, saved, auto }; }
