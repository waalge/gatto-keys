import { createByteDestination, type ByteDestinationState, type ByteSendOutcome } from './destination.ts';

/** A deliberately small test boundary, not a GATT implementation or profile API. */
export interface FakeSessionState extends ByteDestinationState {
  readonly deviceId: string;
  readonly sessionId: string;
}

export interface ReceivedBytes {
  readonly deviceId: string;
  readonly sessionId: string;
  readonly bytes: Uint8Array;
}

export interface ByteCapability {
  send(bytes: Uint8Array): Promise<ByteSendOutcome>;
}

export interface FakeApplicationSession {
  readonly state: FakeSessionState;
  readonly bytes: ByteCapability;
  subscribeState(listener: (state: FakeSessionState) => void): () => void;
  subscribeReceived(listener: (event: ReceivedBytes) => void): () => void;
  /** Simulate successful setup. Loss of readiness is represented by close(). */
  ready(): void;
  /** Simulate a transient device message; returns false if the session is not ready. */
  receive(bytes: Uint8Array): boolean;
  close(): void;
}

/** Each reconnect should create a new instance with a new sessionId. */
export function createFakeApplicationSession(options: {
  readonly deviceId: string;
  readonly sessionId: string;
  readonly sink: (bytes: Uint8Array) => Promise<unknown>;
  readonly maxPending?: number;
}): FakeApplicationSession {
  const destination = createByteDestination({ sink: options.sink, maxPending: options.maxPending });
  const listeners = new Set<(event: ReceivedBytes) => void>();
  const stateFor = (state: ByteDestinationState): FakeSessionState => Object.freeze({
    deviceId: options.deviceId, sessionId: options.sessionId, ...state,
  });
  return {
    get state() { return stateFor(destination.state); },
    // Consumers can send, but cannot alter the session's readiness or lifetime.
    bytes: Object.freeze({ send: (bytes: Uint8Array) => destination.send(bytes) }),
    subscribeState(listener) { return destination.subscribe(state => listener(stateFor(state))); },
    subscribeReceived(listener) {
      if (destination.state.closed) return () => {};
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    ready() { destination.setReady(true); },
    receive(bytes) {
      if (!(bytes instanceof Uint8Array)) throw new TypeError('receive expects a Uint8Array');
      if (!destination.state.ready || destination.state.closed) return false;
      const snapshot = new Uint8Array(bytes);
      for (const listener of [...listeners]) {
        if (destination.state.closed) break;
        if (!listeners.has(listener)) continue;
        try {
          listener({ deviceId: options.deviceId, sessionId: options.sessionId, bytes: new Uint8Array(snapshot) });
        } catch (error) { console.error('Session receive listener failed:', error); }
      }
      return true;
    },
    close() {
      listeners.clear();
      destination.close();
    },
  };
}
