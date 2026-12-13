import assert from 'node:assert/strict';
import test from 'node:test';
import { createEventLog, formatClock } from '../web/gatto-keys/event-log.mjs';

test('log export is chronological JSONL, bounded, and uses UTC timestamps', () => {
  const now = new Date('2026-12-13T23:59:10.123Z');
  const log = createEventLog(2, () => now);
  assert.equal(log.toJSONL(), '');
  log.record('app.opened');
  log.record('connection.ready', { session: 1 });
  log.record('write.acknowledged', { session: 1, bytes: 20 });
  const lines = log.toJSONL().split('\n');
  assert.equal(lines.pop(), '');
  assert.deepEqual(lines.map(line => JSON.parse(line)), [
    { timestamp: now.toISOString(), event: 'connection.ready', details: { session: 1 } },
    { timestamp: now.toISOString(), event: 'write.acknowledged', details: { session: 1, bytes: 20 } },
  ]);
});

test('clock uses local 24-hour time and pads fields', () => {
  assert.equal(formatClock(new Date(2026, 11, 13, 0, 3, 4, 5)), '00:03:04.005');
  assert.equal(formatClock(new Date(2026, 11, 13, 23, 3, 4, 5)), '23:03:04.005');
});
