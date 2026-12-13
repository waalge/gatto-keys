import { keys } from './keys.mjs';
import { defaultLayout, layouts } from './layouts.mjs';

const ctrlMappings = new Map([
  ...[...'@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_'].map((char, byte) => [`Ctrl+${char}`, formatHex([byte])]),
  ['Ctrl+Space', '00'],
  ['Ctrl+?', '7F'],
]);

export const payloadLabels = new Map(
  [...keys.values()].filter(key => !key.action).flatMap(({ id, shifted, label = id }) => shifted
    ? [[id, label], [shifted, `${shifted} (Shift + ${label})`]]
    : [[id, label]]),
);
for (const id of ctrlMappings.keys()) payloadLabels.set(id, id);

export const defaults = Object.freeze({
  service: '6c1cb100-699b-4d17-a68c-c083dce83a7c',
  characteristic: '6c1cb101-699b-4d17-a68c-c083dce83a7c',
  layout: defaultLayout,
  theme: 'system',
  ticker: true,
  tickerHex: false,
  overrides: Object.freeze({}),
});

function uuid(value, label) {
  if (typeof value !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value.trim())) {
    throw new Error(`Enter a full ${label} UUID (8-4-4-4-12 hex digits).`);
  }
  return value.trim().toLowerCase();
}

export function parsePayload(format, value) {
  if (format === 'ascii' && typeof value === 'string' && /^[\x20-\x7e]{1,20}$/.test(value)) {
    return Uint8Array.from(value, char => char.charCodeAt(0));
  }
  if (format === 'hex' && typeof value === 'string') {
    const parts = value.trim().split(/\s+/);
    if (parts.length <= 20 && parts.every(part => /^[0-9a-f]{2}$/i.test(part))) {
      return Uint8Array.from(parts, part => Number.parseInt(part, 16));
    }
    throw new Error('Enter 1–20 space-separated hex bytes (00–FF).');
  }
  throw new Error('Use 1–20 printable ASCII characters or 1–20 space-separated hex bytes.');
}

function formatHex(bytes) {
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

export function validateProfile(profile) {
  const service = uuid(profile?.service, 'service');
  const characteristic = uuid(profile.characteristic, 'characteristic');
  const { overrides, layout: savedLayout = defaults.layout, theme = defaults.theme, ticker = defaults.ticker, tickerHex = defaults.tickerHex } = profile;
  const layout = ['standard', 'thumb'].includes(savedLayout) ? defaults.layout : savedLayout;
  if (typeof layout !== 'string' || !Object.hasOwn(layouts, layout)) {
    throw new Error('Unknown keyboard layout.');
  }
  if (!['system', 'light', 'dark'].includes(theme)) throw new Error('Unknown theme.');
  if (typeof ticker !== 'boolean' || typeof tickerHex !== 'boolean') throw new Error('Invalid ticker setting.');
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new Error('Invalid key overrides.');
  }
  const entries = Object.entries(overrides).map(([key, spec]) => {
    if (!payloadLabels.has(key)) throw new Error('Unknown key in profile.');
    const format = spec?.format;
    const bytes = parsePayload(format, spec?.value);
    const value = format === 'ascii' ? spec.value : formatHex(bytes);
    return [key, { format, value }];
  });
  return { service, characteristic, layout, theme, ticker, tickerHex, overrides: Object.fromEntries(entries) };
}

export function keyMapping(profile, key) {
  const override = profile.overrides[key];
  if (override) return { ...override, custom: true };
  const hex = keys.get(key)?.hex ?? ctrlMappings.get(key);
  return hex
    ? { format: 'hex', value: hex, custom: false }
    : { format: 'ascii', value: key, custom: false };
}

export function keyMappingsInHexOrder(profile) {
  return [...payloadLabels].map(([id, label]) => {
    const { format, value, custom } = keyMapping(profile, id);
    return { id, label, hex: format === 'hex' ? value : formatHex(parsePayload(format, value)), custom };
  }).sort((a, b) => (a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0) || a.label.localeCompare(b.label));
}

function keyId(key, shifted) {
  return (shifted && key.shifted) || key.id;
}

export function keyStroke(profile, key, { shift = false, ctrl = false, alt = false } = {}) {
  let id = keyId(key, shift);
  if (ctrl) {
    const combo = `Ctrl+${id === 'Space' ? id : id.toUpperCase()}`;
    if (ctrlMappings.has(combo)) id = combo;
  }
  const { format, value } = keyMapping(profile, id);
  let bytes = parsePayload(format, value);
  let showHex = format === 'hex' || profile.tickerHex;
  if (alt) {
    bytes = Uint8Array.of(0x1b, ...bytes);
    showHex = true;
  }
  return {
    bytes,
    tokens: showHex ? formatHex(bytes).split(' ').map(byte => `0x${byte}`)
      : [...value].map(char => char === ' ' ? '␣' : char),
  };
}

export function tickerTokens(profile, key, shifted) {
  return keyStroke(profile, key, { shift: shifted }).tokens;
}

export function payloadFor(profile, key, shifted) {
  return keyStroke(profile, key, { shift: shifted }).bytes;
}
