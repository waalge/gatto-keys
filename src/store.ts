// Best-effort persistence. Every operation is safe: if localStorage is
// blocked (sandboxed iframe, quota, private mode quirks) or absent, the
// store degrades once to its in-memory mirror and keeps working for the
// session. `memoryOnly` skips localStorage entirely (demo mode), so callers
// never branch on storage availability.

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Store {
  get(name: string): string | null;
  set(name: string, value: string): void;
  remove(name: string): void;
  getJson<T extends object>(name: string): T | null;
  setJson(name: string, value: object): void;
}

export function createStore({ memoryOnly = false, storage = globalThis.localStorage as StorageLike | undefined, onDegraded }: { memoryOnly?: boolean; storage?: StorageLike; onDegraded?(): void } = {}): Store {
  const memory = new Map<string, string>();
  let live = !memoryOnly;
  const degrade = () => { if (live) { live = false; onDegraded?.(); } };
  const get = (name: string): string | null => {
    if (live && storage) {
      try { return storage.getItem(name); } catch { degrade(); }
    }
    if (live) degrade();
    return memory.get(name) ?? null;
  };
  const set = (name: string, value: string) => {
    memory.set(name, value);
    if (live && storage) {
      try { storage.setItem(name, value); } catch { degrade(); }
    }
  };
  const remove = (name: string) => {
    memory.delete(name);
    if (live && storage) {
      try { storage.removeItem(name); } catch { degrade(); }
    }
  };
  const getJson = <T extends object>(name: string): T | null => {
    const raw = get(name);
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed as T : null;
    } catch { return null; }
  };
  return { get, set, remove, getJson, setJson: (name, value) => set(name, JSON.stringify(value)) };
}
