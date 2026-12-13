import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, keyMapping, layouts, parsePayload, payloadFor, payloadLabels, rows, rowsForLayout, tickerTokens, validateProfile } from '../web/gatto-keys/profile.mjs';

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

test('layout presets keep Enter at bottom right and contain each key once', () => {
  const original = rows.flat().map(key => key.id).sort();
  for (const layout of Object.keys(layouts)) {
    const arranged = rowsForLayout(layout);
    assert.deepEqual(arranged.flat().map(key => key.id).sort(), original);
    assert.equal(arranged.at(-1).at(-1).id, 'Enter');
  }
  assert.equal(rowsForLayout('standard').at(-2).at(-1).id, 'Backspace');
  assert.equal(rowsForLayout('thumb').at(-1).at(-2).id, 'Backspace');
  const { layout, ...olderProfile } = defaults;
  assert.equal(validateProfile(olderProfile).layout, 'standard');
  assert.equal(validateProfile({ ...olderProfile, layout: 'thumb' }).layout, 'thumb');
  assert.throws(() => validateProfile({ ...olderProfile, layout: 'custom' }), /Unknown keyboard layout/);
});

test('mapping labels show text for printable keys and hex for default controls', () => {
  assert.deepEqual(keyMapping(defaults, 'A'), { format: 'ascii', value: 'A', custom: false });
  for (const [key, value] of [['Enter', '0A'], ['Backspace', '08'], ['Space', '20']]) {
    assert.deepEqual(keyMapping(defaults, key), { format: 'hex', value, custom: false });
  }
  const profile = validateProfile({
    ...defaults,
    overrides: { A: { format: 'ascii', value: ' A ' }, Enter: { format: 'hex', value: '0d 0a' } },
  });
  assert.deepEqual(keyMapping(profile, 'A'), { format: 'ascii', value: ' A ', custom: true });
  assert.deepEqual(keyMapping(profile, 'Enter'), { format: 'hex', value: '0D 0A', custom: true });
});

test('ticker shows active text mappings or individual 0x bytes', () => {
  const a = { id: 'a', shifted: 'A' };
  const profile = validateProfile({
    ...defaults,
    overrides: { A: { format: 'ascii', value: 'Hi ' }, Enter: { format: 'hex', value: '0d 0a' } },
  });
  assert.deepEqual(tickerTokens(profile, a, false), ['a']);
  assert.deepEqual(tickerTokens(profile, a, true), ['H', 'i', '␣']);
  assert.deepEqual(tickerTokens(profile, { id: 'Enter' }, false), ['0x0D', '0x0A']);
  assert.deepEqual(tickerTokens(defaults, { id: 'Backspace' }, false), ['0x08']);
  assert.deepEqual(tickerTokens({ ...profile, tickerHex: true }, a, true), ['0x48', '0x69', '0x20']);
});

test('ticker defaults on for older settings and can be turned off', () => {
  const { ticker, tickerHex, ...olderProfile } = defaults;
  assert.equal(validateProfile(olderProfile).ticker, true);
  assert.equal(validateProfile(olderProfile).tickerHex, false);
  assert.equal(validateProfile({ ...olderProfile, ticker: false }).ticker, false);
  assert.equal(validateProfile({ ...olderProfile, tickerHex: true }).tickerHex, true);
  assert.throws(() => validateProfile({ ...olderProfile, ticker: 'yes' }), /Invalid ticker/);
});

test('theme follows the system by default and accepts light or dark overrides', () => {
  const { theme, ...olderProfile } = defaults;
  assert.equal(validateProfile(olderProfile).theme, 'system');
  for (const mode of ['system', 'light', 'dark']) {
    const saved = JSON.parse(JSON.stringify({ ...olderProfile, theme: mode }));
    assert.equal(validateProfile(saved).theme, mode);
  }
  assert.throws(() => validateProfile({ ...defaults, theme: 'night' }), /Unknown theme/);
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
