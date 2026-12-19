/**
 * Provisional session-bound byte destination. This deliberately models only raw
 * byte delivery: it has no layout, modifier, draft, retry, or GATT semantics.
 *
 * `maxPending` bounds all accepted unresolved operations (including the one in
 * flight). Input is copied on acceptance and copied again for the sink. A sink
 * resolution means only that the sink's operation completed; rejection cannot
 * prove that no bytes escaped, so it is conservatively `unknown`. Readiness may
 * be granted after setup; losing it closes this destination permanently. A new
 * connection must create a new destination, never resume the old queue.
 */
export type ByteSendOutcome =
  | { readonly status: 'sent' }
  | { readonly status: 'not-sent'; readonly reason: 'not-ready' | 'full' | 'closed' }
  | { readonly status: 'unknown'; readonly reason: 'sink-failed' | 'closed' };

export interface ByteDestinationState {
  readonly ready: boolean;
  readonly closed: boolean;
}

export interface ByteDestination {
  readonly state: ByteDestinationState;
  subscribe(listener: (state: ByteDestinationState) => void): () => void;
  setReady(ready: boolean): void;
  send(bytes: Uint8Array): Promise<ByteSendOutcome>;
  close(): void;
}

interface PendingSend {
  readonly bytes: Uint8Array;
  readonly resolve: (outcome: ByteSendOutcome) => void;
  settled: boolean;
  started: boolean;
}

export function createByteDestination(options: {
  /** One sink operation. Resolution confirms only its own completion. */
  readonly sink: (bytes: Uint8Array) => Promise<unknown>;
  readonly ready?: boolean;
  /** Maximum accepted unresolved sends, including an in-flight send. */
  readonly maxPending?: number;
}): ByteDestination {
  const maxPending = options.maxPending ?? 16;
  if (!Number.isInteger(maxPending) || maxPending < 1) {
    throw new RangeError('maxPending must be a positive integer');
  }

  let current: ByteDestinationState = Object.freeze({ ready: options.ready ?? false, closed: false });
  let active: PendingSend | undefined;
  const queue: PendingSend[] = [];
  const listeners = new Set<(state: ByteDestinationState) => void>();

  function publish(ready: boolean, closed = current.closed) {
    if (current.ready === ready && current.closed === closed) return;
    current = Object.freeze({ ready, closed });
    const snapshot = current;
    for (const listener of [...listeners]) {
      if (current !== snapshot) break;
      if (!listeners.has(listener)) continue;
      try { listener(snapshot); } catch (error) { console.error('Destination state listener failed:', error); }
    }
  }

  function settle(item: PendingSend, outcome: ByteSendOutcome) {
    if (item.settled) return;
    item.settled = true;
    item.resolve(Object.freeze(outcome));
  }

  function pump() {
    if (active || !current.ready || current.closed || queue.length === 0) return;
    const item = queue.shift()!;
    active = item;
    // A fresh copy prevents the sink from mutating the retained acceptance snapshot.
    Promise.resolve().then(() => {
      if (active !== item || item.settled) return undefined;
      item.started = true;
      return options.sink(new Uint8Array(item.bytes));
    }).then(
      () => settle(item, { status: 'sent' }),
      () => settle(item, { status: 'unknown', reason: 'sink-failed' }),
    ).finally(() => {
      if (active !== item) return; // close already invalidated this completion
      active = undefined;
      pump();
    });
  }

  function close() {
    if (current.closed) return;
    publish(false, true);
    if (active) {
      settle(active, active.started
        ? { status: 'unknown', reason: 'closed' }
        : { status: 'not-sent', reason: 'closed' });
      active = undefined;
    }
    for (const item of queue.splice(0)) settle(item, { status: 'not-sent', reason: 'closed' });
    listeners.clear();
  }

  return {
    get state() { return current; },
    subscribe(listener) {
      if (!current.closed) listeners.add(listener);
      try { listener(current); } catch (error) { console.error('Destination state listener failed:', error); }
      if (current.closed) return () => {};
      let subscribed = true;
      return () => {
        if (!subscribed) return;
        subscribed = false;
        listeners.delete(listener);
      };
    },
    setReady(ready) {
      if (current.closed) return;
      if (!ready && current.ready) { close(); return; }
      publish(Boolean(ready));
      pump();
    },
    send(bytes) {
      if (!(bytes instanceof Uint8Array)) throw new TypeError('send expects a Uint8Array');
      if (current.closed) return Promise.resolve(Object.freeze({ status: 'not-sent', reason: 'closed' }));
      if (!current.ready) return Promise.resolve(Object.freeze({ status: 'not-sent', reason: 'not-ready' }));
      if ((active && !active.settled ? 1 : 0) + queue.length >= maxPending) {
        return Promise.resolve(Object.freeze({ status: 'not-sent', reason: 'full' }));
      }
      const snapshot = new Uint8Array(bytes);
      const promise = new Promise<ByteSendOutcome>(resolve => {
        queue.push({ bytes: snapshot, resolve, settled: false, started: false });
      });
      pump();
      return promise;
    },
    close,
  };
}
