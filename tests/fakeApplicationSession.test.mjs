import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeApplicationSession } from '../src/fakeApplicationSession.ts';

const tick = () => new Promise(resolve => setImmediate(resolve));
const session = (deviceId, sessionId, sink = async () => {}) =>
  createFakeApplicationSession({ deviceId, sessionId, sink });

test('state snapshots are scoped, initially unavailable, and closed subscriptions end', () => {
  const a = session('device-a', 'session-a');
  const b = session('device-b', 'session-b');
  const states = [];
  a.subscribeState(state => states.push(state));
  a.ready();
  assert.deepEqual(a.state, { deviceId: 'device-a', sessionId: 'session-a', ready: true, closed: false });
  assert.equal(b.state.ready, false);
  a.close();
  a.ready();
  assert.deepEqual(states.map(s => [s.ready, s.closed]), [[false, false], [true, false], [false, true]]);
  assert.equal(Object.isFrozen(states[0]), true);
});

test('receive events are transient, scoped, copied per subscriber, and stop on close', () => {
  const a = session('device-a', 'session-a');
  const b = session('device-b', 'session-b');
  const received = [];
  a.subscribeReceived(event => { event.bytes[0] = 99; });
  const unsubscribe = a.subscribeReceived(event => received.push(event));
  b.subscribeReceived(() => assert.fail('event crossed sessions'));
  assert.equal(a.receive(new Uint8Array([1])), false);
  a.ready();
  const source = new Uint8Array([1, 2]);
  assert.equal(a.receive(source), true);
  source[1] = 88;
  assert.deepEqual(received.map(e => [e.deviceId, e.sessionId, [...e.bytes]]), [['device-a', 'session-a', [1, 2]]]);
  const late = [];
  a.subscribeReceived(event => late.push(event));
  assert.equal(late.length, 0);
  unsubscribe();
  a.receive(new Uint8Array([3]));
  assert.equal(received.length, 1);
  assert.equal(late.length, 1);
  a.close();
  assert.equal(a.receive(new Uint8Array([4])), false);
  assert.equal(late.length, 1);
});

test('disconnect resolves in-flight and queued sends honestly; a fresh session does not replay', async () => {
  const pending = Promise.withResolvers();
  const calls = [];
  const old = session('device', 'old', bytes => { calls.push([...bytes]); return pending.promise; });
  old.ready();
  const first = old.bytes.send(new Uint8Array([1]));
  const second = old.bytes.send(new Uint8Array([2]));
  await tick();
  old.close();
  assert.deepEqual(await first, { status: 'unknown', reason: 'closed' });
  assert.deepEqual(await second, { status: 'not-sent', reason: 'closed' });
  const freshCalls = [];
  const fresh = session('device', 'new', async bytes => { freshCalls.push([...bytes]); });
  fresh.ready();
  pending.resolve();
  await tick();
  assert.deepEqual(calls, [[1]]);
  assert.deepEqual(freshCalls, []);
  assert.deepEqual(await fresh.bytes.send(new Uint8Array([3])), { status: 'sent' });
  assert.deepEqual(freshCalls, [[3]]);
});

test('closing during receive stops remaining listeners', () => {
  const s = session('device', 'session');
  s.ready();
  s.subscribeReceived(() => s.close());
  s.subscribeReceived(() => assert.fail('called after close'));
  s.receive(new Uint8Array([1]));
  assert.equal(s.state.closed, true);
});
