import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeText, maxTextBytes } from '../web/gatto-keys/text.mjs';

test('text is UTF-8, preserves whitespace and uses complete characters in each write', () => {
  const input = `${'a'.repeat(19)}🐈\n café\r\n  `;
  const { chunks, byteLength } = encodeText(input);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 19);
  assert.ok(chunks.every(chunk => chunk.length <= 20));
  assert.equal(chunks.map(chunk => new TextDecoder('utf-8', { fatal: true }).decode(chunk)).join(''), input);
  assert.equal(byteLength, new TextEncoder().encode(input).length);
});

test('the text byte limit allows a full block and rejects oversize instead of truncating', () => {
  assert.deepEqual(encodeText(''), { chunks: [], byteLength: 0 });
  assert.equal(encodeText('a'.repeat(maxTextBytes)).byteLength, maxTextBytes);
  assert.throws(() => encodeText('a'.repeat(maxTextBytes + 1)), /at most 4096/);
  assert.throws(() => encodeText('é'.repeat(maxTextBytes)), /at most 4096/);
});
