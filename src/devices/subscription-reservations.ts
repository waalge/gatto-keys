import type { Runtime } from '../runtime.ts';

// Releases from an old connection must not decrement the new connection's count.
const generations = new WeakMap<Runtime, object>();
export function clearSubscriptions(runtime: Runtime) {
  generations.set(runtime, {});
  runtime.subscriptions = 0;
}
export function reserveSubscription(runtime: Runtime) {
  let generation = generations.get(runtime);
  if (!generation) { generation = {}; generations.set(runtime, generation); }
  runtime.subscriptions++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (generations.get(runtime) === generation) runtime.subscriptions = Math.max(0, runtime.subscriptions - 1);
  };
}
