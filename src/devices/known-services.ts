// Locally remembered associations, not browser grants or discovered services.
// The device ID is the browser-provided identifier; names are not stable keys.
import { shallowRef } from 'vue';
import { key, uuid } from '../bluetooth.ts';
import type { Store } from '../store.ts';

export const knownServicesKey = `${key}.known-services`;

type Row = { id: string; services: string[] };

export function createKnownServices(storage: Store, storageKey = knownServicesKey) {
  const entries = new Map<string, Set<string>>();
  const saved = storage.getJson<unknown[]>(storageKey);
  if (Array.isArray(saved)) {
    for (const row of saved) {
      if (!row || typeof row !== 'object') continue;
      const { id, services } = row as Partial<Row>;
      if (typeof id !== 'string' || !id || !Array.isArray(services)) continue;
      for (const value of services) {
        if (typeof value !== 'string') continue;
        try {
          const normalized = uuid(value);
          if (!entries.has(id)) entries.set(id, new Set());
          entries.get(id)!.add(normalized);
        } catch { /* Ignore corrupt UUIDs without losing other associations. */ }
      }
    }
  }
  // Replacing the ref makes reads reactive without exposing mutable state.
  const state = shallowRef(entries);
  function persist(next: Map<string, Set<string>>) {
    state.value = next;
    const rows: Row[] = Array.from(next, ([id, services]) => ({ id, services: [...services] }));
    if (rows.length) storage.setJson(storageKey, rows);
    else storage.remove(storageKey);
  }
  function list(id: string): string[] { return [...(state.value.get(id) ?? [])]; }
  function add(id: string, value: string): void {
    if (!id) throw new Error('Device ID is required');
    const normalized = uuid(value);
    const next = new Map(state.value);
    const services = new Set(next.get(id));
    if (services.has(normalized)) return;
    services.add(normalized);
    next.set(id, services);
    persist(next);
  }
  function remove(id: string, value: string): void {
    const normalized = uuid(value);
    const existing = state.value.get(id);
    if (!existing?.has(normalized)) return;
    const next = new Map(state.value);
    const services = new Set(existing);
    services.delete(normalized);
    if (services.size) next.set(id, services);
    else next.delete(id);
    persist(next);
  }
  function clear(id: string): void {
    if (!state.value.has(id)) return;
    const next = new Map(state.value);
    next.delete(id);
    persist(next);
  }
  return { list, add, remove, clear };
}
