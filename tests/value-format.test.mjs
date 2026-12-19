import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isUtf8Value, decodeUtf8 } from '../src/value-format.mjs';

const gss = JSON.parse(readFileSync(new URL('../src/gss.json', import.meta.url)));

test('offers UTF-8 only for a single variable-length UTF-8 field', () => {
  assert.equal(isUtf8Value(gss['org.bluetooth.characteristic.manufacturer_name_string']), true);
  assert.equal(isUtf8Value({ structure: [{ type: 'utf8s', size: 'variable' }, { type: 'uint8' }] }), false);
  assert.equal(isUtf8Value({ structure: [{ type: 'utf8s', size: '16' }] }), false);
  assert.equal(isUtf8Value(undefined), false);
});

test('decodes UTF-8 without silently replacing invalid bytes', () => {
  assert.equal(decodeUtf8(new TextEncoder().encode('Gatto 🐈')), 'Gatto 🐈');
  assert.equal(decodeUtf8(new Uint8Array([0xff])), null);
  assert.equal(decodeUtf8(new Uint8Array()), '');
});
