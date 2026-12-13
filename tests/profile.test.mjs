import assert from 'node:assert/strict';
import test from 'node:test';
import { keys } from '../web/gatto-keys/keys.mjs';
import { layouts, resolveLayout } from '../web/gatto-keys/layouts.mjs';
import { defaults, keyMapping, keyMappingsInHexOrder, keyStroke, parsePayload, payloadFor, payloadLabels, tickerTokens, validateProfile } from '../web/gatto-keys/profile.mjs';

test('the key catalog covers every US QWERTY printable on the base and Shift layers', () => {
  const printables = [...keys.values()].filter(key => key.shifted)
    .flatMap(key => [payloadFor(defaults, key, false)[0], payloadFor(defaults, key, true)[0]]);
  const space = payloadFor(defaults, { id: 'Space' }, true);
  assert.deepEqual([...printables, ...space].sort((a, b) => a - b), Array.from({ length: 95 }, (_, i) => i + 32));
  assert.equal(payloadLabels.has('Shift'), false);
});

test('the demo taps produce Hi, a space, a corrected typo, LF, and Ok', () => {
  const taps = [['h', true], ['i'], ['Space'], ['x'], ['Backspace'], ['Enter'], ['o', true], ['k']];
  const bytes = taps.flatMap(([id, shift]) => [...payloadFor(defaults, keys.get(id), shift)]);
  assert.deepEqual(bytes, [0x48, 0x69, 0x20, 0x78, 0x08, 0x0a, 0x4f, 0x6b]);
});

test('compact QWERTY keeps its four-key bottom row on both layers and separates controls', () => {
  for (const id of Object.keys(layouts)) {
    const { rows } = resolveLayout(id);
    assert.ok(rows.length && rows.every(row => row.length), id);
    assert.equal(validateProfile({ ...defaults, layout: id }).layout, id);
  }
  const { rows, symbols, bottom, navigation, controls } = resolveLayout('hacker');
  const ids = slots => slots.map(({ key }) => key.id);
  assert.deepEqual(rows.map(ids), [
    [...'qwertyuiop'],
    [...'asdfghjkl'],
    [...'zxcvbnm,.', 'Backspace'],
  ]);
  assert.deepEqual(symbols.map(ids), [
    [...'1234567890'],
    ['`', '-', '=', '[', ']', '\\'],
    [';', "'", ',', '.', '/', 'Backspace'],
  ]);
  assert.deepEqual(ids(bottom), ['Shift', 'Symbols', 'Space', 'Enter']);
  assert.deepEqual(ids(controls), ['Escape', 'Tab', 'Ctrl', 'Alt', 'Fn', 'Delete']);
  assert.deepEqual(ids(navigation), [
    'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight',
  ]);
  assert.ok(navigation.every(slot => !slot.fn));
  const slots = [...rows.flat(), ...symbols.flat(), ...bottom, ...navigation, ...controls];
  assert.deepEqual(new Set(slots.flatMap(({ key, fn }) => fn ? [key.id, fn.id] : [key.id])), new Set(keys.keys()));
  assert.deepEqual(slots.map(slot => slot.fn?.id).filter(id => id?.startsWith('F')),
    Array.from({ length: 12 }, (_, i) => `F${i + 1}`));
});

test('retired presets migrate without losing saved overrides', () => {
  const { layout, ...olderProfile } = defaults;
  assert.equal(validateProfile(olderProfile).layout, 'hacker');
  for (const layout of ['standard', 'thumb']) {
    const overrides = { Enter: { format: 'hex', value: '0D' } };
    assert.deepEqual(validateProfile({ ...olderProfile, layout, overrides }), { ...defaults, overrides });
  }
  assert.throws(() => validateProfile({ ...olderProfile, layout: 'custom' }), /Unknown keyboard layout/);
});

test('navigation keys send terminal sequences and support per-key overrides', () => {
  for (const [id, hex] of Object.entries({
    Tab: '09', Escape: '1B', Home: '1B 5B 48', End: '1B 5B 46', Delete: '1B 5B 33 7E',
    PageUp: '1B 5B 35 7E', PageDown: '1B 5B 36 7E', ArrowLeft: '1B 5B 44',
    ArrowUp: '1B 5B 41', ArrowDown: '1B 5B 42', ArrowRight: '1B 5B 43',
  })) {
    const bytes = hex.split(' ').map(byte => Number.parseInt(byte, 16));
    assert.ok(payloadLabels.has(id));
    assert.deepEqual(keyMapping(defaults, id), { format: 'hex', value: hex, custom: false });
    assert.deepEqual([...payloadFor(defaults, keys.get(id), false)], bytes);
    assert.deepEqual([...payloadFor(defaults, keys.get(id), true)], bytes);
  }
  const profile = validateProfile({ ...defaults, overrides: { PageUp: { format: 'hex', value: 'ff 01' } } });
  assert.deepEqual([...payloadFor(profile, keys.get('PageUp'), false)], [255, 1]);
  assert.deepEqual(tickerTokens(profile, keys.get('PageUp'), false), ['0xFF', '0x01']);
  assert.deepEqual(tickerTokens(defaults, keys.get('PageUp'), false), ['0x1B', '0x5B', '0x35', '0x7E']);
});

test('Fn outputs use normal overrides and terminal Ctrl and Alt modify a stroke', () => {
  assert.deepEqual([...keyStroke(defaults, keys.get('F1')).bytes], [27, 79, 80]);
  assert.deepEqual([...keyStroke(defaults, keys.get('F12')).bytes], [27, 91, 50, 52, 126]);
  assert.deepEqual(keyStroke(defaults, keys.get('c'), { ctrl: true }), {
    bytes: Uint8Array.of(3), tokens: ['0x03'],
  });
  assert.deepEqual([...keyStroke(defaults, keys.get('Space'), { ctrl: true }).bytes], [0]);
  assert.deepEqual([...keyStroke(defaults, keys.get('/'), { ctrl: true, shift: true }).bytes], [127]);
  assert.deepEqual([...keyStroke(defaults, keys.get('c'), { ctrl: true, alt: true }).bytes], [27, 3]);
  assert.deepEqual([...keyStroke(defaults, keys.get('x'), { alt: true, shift: true }).bytes], [27, 88]);
  const profile = validateProfile({ ...defaults, overrides: { F1: { format: 'ascii', value: 'custom' } } });
  assert.deepEqual([...keyStroke(profile, keys.get('F1'), { alt: true }).bytes], [27, 99, 117, 115, 116, 111, 109]);
  for (const id of ['Shift', 'Ctrl', 'Alt', 'Fn', 'Symbols']) assert.equal(payloadLabels.has(id), false);
});

test('Ctrl combinations have editable mappings independent of their base keys', () => {
  assert.deepEqual(keyMapping(defaults, 'Ctrl+C'), { format: 'hex', value: '03', custom: false });
  assert.equal(keyMapping(defaults, 'Ctrl+_').value, '1F');
  assert.equal(keyMapping(defaults, 'Ctrl+?').value, '7F');
  const overrides = {
    'Ctrl+C': { format: 'hex', value: 'fe 03' },
    c: { format: 'hex', value: '21' },
  };
  const profile = validateProfile({ ...defaults, overrides });
  assert.deepEqual(keyMappingsInHexOrder(profile).find(row => row.id === 'Ctrl+C'),
    { id: 'Ctrl+C', label: 'Ctrl+C', hex: 'FE 03', custom: true });
  for (const shift of [false, true]) {
    assert.deepEqual(keyStroke(profile, keys.get('c'), { ctrl: true, shift }), {
      bytes: Uint8Array.of(254, 3), tokens: ['0xFE', '0x03'],
    });
  }
  assert.deepEqual([...keyStroke(profile, keys.get('c'), { ctrl: true, alt: true }).bytes], [27, 254, 3]);
  assert.deepEqual([...keyStroke(profile, keys.get('c')).bytes], [33]);
  assert.throws(() => validateProfile({ ...defaults, overrides: { Ctrl: overrides['Ctrl+C'] } }), /Unknown key/);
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

test('the editable table lists all sendable keys in effective hex byte order', () => {
  const profile = validateProfile({
    ...defaults,
    overrides: {
      A: { format: 'ascii', value: ' A ' },
      Backspace: { format: 'hex', value: 'ff 00' },
      Enter: { format: 'hex', value: '00 0a' },
    },
  });
  const rows = keyMappingsInHexOrder(profile);
  assert.deepEqual(new Set(rows.map(row => row.id)), new Set(payloadLabels.keys()));
  assert.equal(rows.length, payloadLabels.size);
  assert.deepEqual(rows.map(row => row.hex), rows.map(row => row.hex).sort());
  assert.deepEqual(rows[2], { id: 'Enter', label: 'Enter', hex: '00 0A', custom: true });
  assert.deepEqual(rows.at(-1), { id: 'Backspace', label: 'Backspace', hex: 'FF 00', custom: true });
  assert.equal(rows.find(row => row.id === 'A').hex, '20 41 20');
  assert.equal(rows.find(row => row.id === 'PageDown').hex, '1B 5B 36 7E');
  assert.equal(rows.find(row => row.id === '!').hex, '21');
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
