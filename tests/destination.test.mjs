import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createByteDestination } from '../src/destination.ts';

const tick = () => new Promise(resolve => setImmediate(resolve));
function controllableSink() {
  const calls = [];
  const sink = bytes => {
    const pending = Promise.withResolvers();
    calls.push({ bytes, ...pending });
    return pending.promise;
  };
  return { sink, calls };
}

test('serializes sends in acceptance order and retains independent byte snapshots', async () => {
  const { sink, calls } = controllableSink();
  const destination = createByteDestination({ sink, ready: true });
  const source = new Uint8Array([1, 2]);
  const first = destination.send(source);
  source[0] = 99;
  const secondSource = new Uint8Array([3]);
  const second = destination.send(secondSource);
  secondSource[0] = 88;

  await tick();
  assert.equal(calls.length, 1);
  assert.deepEqual([...calls[0].bytes], [1, 2]);
  calls[0].bytes[1] = 77;
  calls[0].resolve();
  assert.deepEqual(await first, { status: 'sent' });
  await tick();
  assert.equal(calls.length, 2);
  assert.deepEqual([...calls[1].bytes], [3]);
  calls[1].resolve();
  assert.deepEqual(await second, { status: 'sent' });
});

test('bounds accepted pending work and reports readiness and capacity rejection', async () => {
  const { sink, calls } = controllableSink();
  const destination = createByteDestination({ sink, maxPending: 2 });
  assert.deepEqual(await destination.send(new Uint8Array([0])), { status: 'not-sent', reason: 'not-ready' });
  destination.setReady(true);
  const first = destination.send(new Uint8Array([1]));
  const second = destination.send(new Uint8Array([2]));
  assert.deepEqual(await destination.send(new Uint8Array([3])), { status: 'not-sent', reason: 'full' });
  await tick();
  assert.equal(calls.length, 1);
  calls[0].resolve();
  await first;
  await tick();
  calls[1].resolve();
  assert.deepEqual(await second, { status: 'sent' });
});

test('sink rejection is unknown, never retried, and the next accepted send proceeds', async () => {
  const { sink, calls } = controllableSink();
  const destination = createByteDestination({ sink, ready: true });
  const failed = destination.send(new Uint8Array([1]));
  const next = destination.send(new Uint8Array([2]));
  await tick();
  calls[0].reject(new Error('transport failed ambiguously'));
  assert.deepEqual(await failed, { status: 'unknown', reason: 'sink-failed' });
  await tick();
  assert.equal(calls.length, 2);
  calls[1].resolve();
  assert.deepEqual(await next, { status: 'sent' });
  assert.equal(calls.length, 2);
});

test('close settles active as unknown and queued as not-sent; late completions are ignored', async () => {
  const { sink, calls } = controllableSink();
  const destination = createByteDestination({ sink, ready: true });
  const active = destination.send(new Uint8Array([1]));
  const queued = destination.send(new Uint8Array([2]));
  await tick();
  destination.close();
  assert.deepEqual(await active, { status: 'unknown', reason: 'closed' });
  assert.deepEqual(await queued, { status: 'not-sent', reason: 'closed' });
  calls[0].resolve();
  await tick();
  assert.equal(calls.length, 1);
  assert.deepEqual(destination.state, { ready: false, closed: true });
  assert.deepEqual(await destination.send(new Uint8Array([3])), { status: 'not-sent', reason: 'closed' });
});

test('close before sink invocation prevents delivery and settles accepted work not-sent', async () => {
  const { sink, calls } = controllableSink();
  const destination = createByteDestination({ sink, ready: true });
  const result = destination.send(new Uint8Array([1]));
  destination.close();
  assert.deepEqual(await result, { status: 'not-sent', reason: 'closed' });
  await tick();
  assert.equal(calls.length, 0);
});

test('readiness subscriptions observe snapshots and are cleaned up on unsubscribe or close', () => {
  const destination = createByteDestination({ sink: async () => {}, ready: false });
  const observed = [];
  const unsubscribe = destination.subscribe(state => observed.push(state));
  assert.deepEqual(observed, [{ ready: false, closed: false }]);
  destination.setReady(true);
  unsubscribe();
  assert.deepEqual(observed, [{ ready: false, closed: false }, { ready: true, closed: false }]);

  const afterClose = [];
  destination.subscribe(state => afterClose.push(state));
  destination.close();
  destination.setReady(true);
  assert.deepEqual(afterClose, [{ ready: true, closed: false }, { ready: false, closed: true }]);
  assert.deepEqual(observed.at(-1), { ready: true, closed: false });
  const late = [];
  const unsubscribeLate = destination.subscribe(state => late.push(state));
  assert.equal(typeof unsubscribeLate, 'function');
  assert.deepEqual(late, [{ ready: false, closed: true }]);
});

test('capacity is available as soon as the preceding result is observed', async () => {
  const destination = createByteDestination({ sink: async () => {}, ready: true, maxPending: 1 });
  assert.deepEqual(await destination.send(new Uint8Array([1])), { status: 'sent' });
  assert.deepEqual(await destination.send(new Uint8Array([2])), { status: 'sent' });
});

test('losing readiness closes the destination and never resumes accepted work', async () => {
  const { sink, calls } = controllableSink();
  const destination = createByteDestination({ sink, ready: true });
  const active = destination.send(new Uint8Array([1]));
  const queued = destination.send(new Uint8Array([2]));
  await tick();
  destination.setReady(false);
  destination.setReady(true);
  assert.deepEqual(await active, { status: 'unknown', reason: 'closed' });
  assert.deepEqual(await queued, { status: 'not-sent', reason: 'closed' });
  calls[0].resolve();
  await tick();
  assert.equal(calls.length, 1);
  assert.deepEqual(destination.state, { ready: false, closed: true });
});
