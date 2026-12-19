import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseusHint } from '../src/devices/baseus-hints.mjs';

const service = '53527aa4-29f7-ae11-4e74-997334782568';
const write = 'ee684b1a-1e9b-ed3e-ee55-f894667e92ac';
const notify = '654b749c-e37f-ae1f-ebab-40ca133e3690';

test('Baseus hints require the exact service, characteristic and action', () => {
  assert.equal(baseusHint('write', service.toUpperCase(), write.toUpperCase()), true);
  assert.equal(baseusHint('watch', service, notify), true);
  assert.equal(baseusHint('watch', service, write), false);
  assert.equal(baseusHint('read', service, notify), false);
  assert.equal(baseusHint('write', 'other', write), false);
  assert.equal(baseusHint('write', service, write, true), false);
  assert.equal(baseusHint('toString', service, write), false);
  assert.equal(baseusHint('write', null, write), false);
});
