function row(normal, shifted) {
  return [...normal].map((id, index) => ({ id, shifted: shifted[index] }));
}

export const rows = [
  row('`1234567890-=', '~!@#$%^&*()_+'),
  row('qwertyuiop[]\\', 'QWERTYUIOP{}|'),
  row("asdfghjkl;'", 'ASDFGHJKL:"'),
  row('zxcvbnm,./', 'ZXCVBNM<>?'),
  [{ id: 'Backspace' }, { id: 'Space' }, { id: 'Enter' }],
];

export const layouts = {
  standard: 'Standard — Backspace above Enter',
  thumb: 'Thumb — Backspace next to Enter',
};

export function rowsForLayout(layout) {
  const [numbers, qwerty, home, bottom, [backspace, space, enter]] = rows;
  return layout === 'thumb'
    ? [numbers, qwerty, home, bottom, [space, backspace, enter]]
    : [numbers, qwerty, home, [...bottom, backspace], [space, enter]];
}

export const payloadLabels = new Map(
  rows.flat().flatMap(({ id, shifted }) => shifted
    ? [[id, id], [shifted, `${shifted} (Shift + ${id})`]]
    : [[id, id]]),
);

export const defaults = Object.freeze({
  service: '6c1cb100-699b-4d17-a68c-c083dce83a7c',
  characteristic: '6c1cb101-699b-4d17-a68c-c083dce83a7c',
  layout: 'standard',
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
  }
  throw new Error('Use 1–20 printable ASCII characters or 1–20 space-separated hex bytes.');
}

function formatHex(bytes) {
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

export function validateProfile(profile) {
  const service = uuid(profile?.service, 'service');
  const characteristic = uuid(profile.characteristic, 'characteristic');
  const { overrides, layout = defaults.layout, theme = defaults.theme, ticker = defaults.ticker, tickerHex = defaults.tickerHex } = profile;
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

const controls = new Map([['Space', 0x20], ['Enter', 0x0a], ['Backspace', 0x08]]);

export function keyMapping(profile, key) {
  const override = profile.overrides[key];
  if (override) return { ...override, custom: true };
  return controls.has(key)
    ? { format: 'hex', value: formatHex([controls.get(key)]), custom: false }
    : { format: 'ascii', value: key, custom: false };
}

function keyId(key, shifted) {
  return (shifted && key.shifted) || key.id;
}

export function tickerTokens(profile, key, shifted) {
  const { format, value } = keyMapping(profile, keyId(key, shifted));
  if (format === 'hex' || profile.tickerHex) {
    const hex = format === 'hex' ? value : formatHex(payloadFor(profile, key, shifted));
    return hex.split(' ').map(byte => `0x${byte}`);
  }
  return [...value].map(char => char === ' ' ? '␣' : char);
}

export function payloadFor(profile, key, shifted) {
  const mapping = keyId(key, shifted);
  const override = profile.overrides[mapping];
  return override ? parsePayload(override.format, override.value)
    : Uint8Array.of(controls.get(mapping) ?? mapping.charCodeAt(0));
}
