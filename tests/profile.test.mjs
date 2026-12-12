import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, parsePayload, payloadFor, payloadLabels, rows, validateProfile } from '../web/gatto-keys/profile.mjs';

test('every US QWERTY printable is covered exactly once on the two layers', () => {
  const printables = rows.flat().filter(key => key.shifted)
    .flatMap(key => [payloadFor(defaults, key, false)[0], payloadFor(defaults, key, true)[0]]);
  const space = payloadFor(defaults, { id: 'Space' }, true);
  assert.deepEqual([...printables, ...space].sort((a, b) => a - b), Array.from({ length: 95 }, (_, i) => i + 32));
  assert.deepEqual(rows.map(keys => keys.map(key => key.id).join('')), [
    '`1234567890-=', 'qwertyuiop[]\\', "asdfghjkl;'", 'zxcvbnm,./', 'BackspaceSpaceEnter',
  ]);
  assert.equal(payloadLabels.has('Shift'), false);
});

test('the demo taps produce Hi, a space, a corrected typo, LF, and Ok', () => {
  const taps = [['h', true], ['i'], ['Space'], ['x'], ['Backspace'], ['Enter'], ['o', true], ['k']];
  const bytes = taps.flatMap(([id, shift]) => [...payloadFor(defaults, rows.flat().find(key => key.id === id), shift)]);
  assert.deepEqual(bytes, [0x48, 0x69, 0x20, 0x78, 0x08, 0x0a, 0x4f, 0x6b]);
});

test('validates and normalizes settings, with independent shifted payloads', () => {
  const profile = validateProfile({
    ...defaults,
    service: ` ${defaults.service.toUpperCase()} `,
    overrides: {
      Enter: { format: 'hex', value: ' 0d  0a ' },
      Backspace: { format: 'hex', value: '7f' },
      A: { format: 'ascii', value: ' A ' },
    },
  });
  assert.deepEqual(validateProfile(JSON.parse(JSON.stringify(profile))), profile);
  assert.equal(profile.service, defaults.service);
  assert.equal(profile.overrides.Enter.value, '0D 0A');
  assert.deepEqual([...payloadFor(profile, { id: 'Enter' }, true)], [13, 10]);
  assert.deepEqual([...payloadFor(profile, { id: 'Backspace' }, false)], [127]);
  assert.deepEqual([...payloadFor(profile, { id: 'a', shifted: 'A' }, true)], [32, 65, 32]);
  assert.deepEqual([...payloadFor(profile, { id: 'a', shifted: 'A' }, false)], [97]);
});

test('rejects malformed profiles', () => {
  for (const profile of [
    null,
    { ...defaults, service: '180f' },
    { ...defaults, characteristic: 123 },
    { ...defaults, overrides: null },
    { ...defaults, overrides: [] },
    { ...defaults, overrides: { Shift: { format: 'hex', value: '01' } } },
    { ...defaults, overrides: { a: null } },
  ]) assert.throws(() => validateProfile(profile));
});

test('only accepts printable ASCII or hex payloads of 1–20 bytes', () => {
  for (const value of ['', 'a\n', '\x1f', '\x7f', 'é', 'x'.repeat(21)]) {
    assert.throws(() => parsePayload('ascii', value));
  }
  for (const value of ['', 'F', '0x0D', 'GG', '0D0A', '00 '.repeat(21)]) {
    assert.throws(() => parsePayload('hex', value));
  }
  assert.throws(() => parsePayload('base64', 'AA'));
  assert.deepEqual([...parsePayload('ascii', ' ')], [32]);
  assert.deepEqual([...parsePayload('hex', '00 fF')], [0, 255]);
  assert.equal(parsePayload('ascii', 'x'.repeat(20)).length, 20);
  assert.equal(parsePayload('hex', 'ff '.repeat(20)).length, 20);
});
