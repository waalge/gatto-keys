import assert from 'node:assert/strict';
import test from 'node:test';
import { createWriteQueue } from '../web/gatto-keys/write-queue.mjs';

function harness(limit) {
  const writes = [];
  const failures = [];
  const queue = createWriteQueue(bytes => {
    const result = Promise.withResolvers();
    writes.push({ bytes: [...bytes], ...result });
    return result.promise;
  }, error => failures.push(error), limit);
  return { queue, writes, failures, tap: (...bytes) => queue.enqueue(Uint8Array.of(...bytes)) };
}

test('writes each tap as one payload in order, waiting for the response', async () => {
  const { tap, writes } = harness();
  assert.equal(tap(65), true);
  assert.equal(tap(13, 10), true);
  assert.equal(tap(66), true);
  assert.deepEqual(writes.map(write => write.bytes), [[65]]);
  writes[0].resolve();
  await writes[0].promise;
  assert.deepEqual(writes.map(write => write.bytes), [[65], [13, 10]]);
  writes[1].resolve();
  await writes[1].promise;
  assert.deepEqual(writes.map(write => write.bytes), [[65], [13, 10], [66]]);
  writes[2].resolve();
  await writes[2].promise;
});

test('reports overflow and accepts fresh taps once there is space', async () => {
  const { tap, writes } = harness(2);
  assert.equal(tap(1), true);
  assert.equal(tap(2), true);
  assert.equal(tap(3), false);
  writes[0].resolve();
  await writes[0].promise;
  assert.equal(tap(4), true);
  writes[1].resolve();
  await writes[1].promise;
  assert.deepEqual(writes.map(write => write.bytes), [[1], [2], [4]]);
  writes[2].resolve();
  await writes[2].promise;
});

test('a block occupies one queue slot and stays contiguous with key taps', async () => {
  const { queue, tap, writes } = harness(3);
  const outcomes = [];
  tap(1);
  assert.equal(queue.enqueueBatch([Uint8Array.of(2), Uint8Array.of(3)], {
    onComplete: () => outcomes.push('block complete'),
  }), true);
  assert.equal(tap(4), true);
  assert.equal(tap(5), false);
  for (const [index, byte] of [1, 2, 3, 4].entries()) {
    assert.equal(writes.length, index + 1);
    assert.deepEqual(writes[index].bytes, [byte]);
    writes[index].resolve();
    await writes[index].promise;
  }
  assert.deepEqual(outcomes, ['block complete']);
});

test('disconnect interrupts a block and reports only the confirmed chunks', async () => {
  const { queue, tap, writes } = harness();
  const discarded = [];
  queue.enqueueBatch([Uint8Array.of(1), Uint8Array.of(2), Uint8Array.of(3)], {
    onDiscard: (...args) => discarded.push(args),
  });
  tap(4);
  writes[0].resolve();
  await writes[0].promise;
  queue.close('user-disconnect');
  assert.deepEqual(discarded, [['user-disconnect', 1]]);
  writes[1].resolve();
  await writes[1].promise;
  assert.deepEqual(writes.map(write => write.bytes), [[1], [2]]);
});

test('disconnect clears pending taps even when an old response arrives after reconnect', async () => {
  const old = harness();
  old.tap(1);
  old.tap(2);
  old.queue.close();
  assert.equal(old.tap(3), false);
  const next = harness();
  next.tap(4);
  old.writes[0].resolve();
  await old.writes[0].promise;
  assert.deepEqual(old.writes.map(write => write.bytes), [[1]]);
  assert.deepEqual(old.failures, []);
  assert.deepEqual(next.writes.map(write => write.bytes), [[4]]);
  next.writes[0].resolve();
  await next.writes[0].promise;
});

test('ignores a stale write rejection after disconnect', async () => {
  const { queue, tap, writes, failures } = harness();
  tap(1);
  tap(2);
  queue.close();
  writes[0].reject(new Error('GATT disconnected'));
  await assert.rejects(writes[0].promise);
  assert.deepEqual(writes.map(write => write.bytes), [[1]]);
  assert.deepEqual(failures, []);
});

test('write failure closes the queue and reports the error once', async () => {
  const { tap, writes, failures } = harness();
  tap(1);
  tap(2);
  const error = new Error('write failed');
  writes[0].reject(error);
  await assert.rejects(writes[0].promise);
  assert.equal(tap(3), false);
  assert.deepEqual(writes.map(write => write.bytes), [[1]]);
  assert.deepEqual(failures, [error]);
});
