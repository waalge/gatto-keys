import assert from 'node:assert/strict';
import test from 'node:test';
import { maxTextBytes, maxWriteBytes, prepareText } from '../web/gatto-keys/text.mjs';

test('text is UTF-8, preserves whitespace and uses complete characters in each write', () => {
  const input = `${'a'.repeat(19)}🐈\n café\r\n  `;
  const { chunks, byteLength } = prepareText(input);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 19);
  assert.ok(chunks.every(chunk => chunk.length <= 20));
  assert.equal(chunks.map(chunk => new TextDecoder('utf-8', { fatal: true }).decode(chunk)).join(''), input);
  assert.equal(byteLength, new TextEncoder().encode(input).length);
});

test('the text byte limit allows a full block and rejects oversize instead of truncating', () => {
  assert.deepEqual(prepareText(''), { chunks: [], byteLength: 0 });
  assert.equal(prepareText('a'.repeat(maxTextBytes)).byteLength, maxTextBytes);
  assert.throws(() => prepareText('a'.repeat(maxTextBytes + 1)), /at most 4096/);
  assert.throws(() => prepareText('é'.repeat(maxTextBytes)), /at most 4096/);
});

const rawBytes = (...args) => prepareText(...args).chunks.flatMap(chunk => [...chunk]);

test('Base16 and standard or URL-safe Base64 decode to raw bytes', () => {
  assert.deepEqual(rawBytes('00 ff\nAb cD', 'b16'), [0, 255, 171, 205]);
  assert.deepEqual(rawBytes('+/8=', 'b64'), [251, 255]);
  assert.deepEqual(rawBytes('-_8', 'b64'), [251, 255]);
  assert.deepEqual(rawBytes('AA\nEC', 'b64'), [0, 1, 2]);
  for (const encoding of ['b16', 'b32', 'b64']) assert.deepEqual(rawBytes('\n ', encoding), []);
});

test('Base32 supports standard, extended hex, and Crockford byte encodings', () => {
  for (const [input, variant] of [
    ['MZXW6===', 'standard'], ['mzxw6', 'standard'], ['CPNMU===', 'hex'], ['CS-QP-Y', 'crockford'],
  ]) assert.deepEqual(rawBytes(input, 'b32', variant), [102, 111, 111]);
  assert.deepEqual(rawBytes('oOLg', 'b32', 'crockford'), [0, 3]);
  assert.deepEqual(rawBytes('Ooog', 'b32', 'crockford'), [0, 1]);
});

test('malformed encoded input is rejected instead of silently dropping data', () => {
  for (const [encoding, input] of [
    ['b16', '1'], ['b16', '0X12'], ['b16', '00='],
    ['b32', 'M'], ['b32', 'MZ======'], ['b32', 'MY='], ['b32', 'M0'],
    ['b64', 'A'], ['b64', 'Zh=='], ['b64', 'Zg='], ['b64', 'Z=g='], ['b64', '+_8='],
  ]) assert.throws(() => prepareText(input, encoding), /Base(?:16|32|64)/, `${encoding}: ${input}`);
  assert.throws(() => prepareText('CSQPY=', 'b32', 'crockford'), /padding/);
});

test('decoded limits apply to bytes; binary writes do not split on UTF-8 boundaries', () => {
  const { chunks, byteLength } = prepareText('80'.repeat(maxWriteBytes + 1), 'b16');
  assert.equal(byteLength, maxWriteBytes + 1);
  assert.deepEqual(chunks.map(chunk => chunk.length), [maxWriteBytes, 1]);
  assert.deepEqual([...chunks[1]], [0x80]);
  assert.equal(prepareText('FF'.repeat(maxTextBytes), 'b16').byteLength, maxTextBytes);
  const tooLong = Buffer.alloc(maxTextBytes + 1).toString('base64');
  assert.throws(() => prepareText(tooLong, 'b64'), /at most 4096 decoded bytes/);
});
