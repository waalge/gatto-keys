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

export const payloadLabels = new Map(
  rows.flat().flatMap(({ id, shifted }) => shifted
    ? [[id, id], [shifted, `${shifted} (Shift + ${id})`]]
    : [[id, id]]),
);

export const defaults = Object.freeze({
  service: '6c1cb100-699b-4d17-a68c-c083dce83a7c',
  characteristic: '6c1cb101-699b-4d17-a68c-c083dce83a7c',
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

export function validateProfile(profile) {
  const service = uuid(profile?.service, 'service');
  const characteristic = uuid(profile.characteristic, 'characteristic');
  const { overrides } = profile;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new Error('Invalid key overrides.');
  }
  const entries = Object.entries(overrides).map(([key, spec]) => {
    if (!payloadLabels.has(key)) throw new Error('Unknown key in profile.');
    const format = spec?.format;
    const bytes = parsePayload(format, spec?.value);
    const value = format === 'ascii' ? spec.value
      : [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    return [key, { format, value }];
  });
  return { service, characteristic, overrides: Object.fromEntries(entries) };
}

const controls = new Map([['Space', 0x20], ['Enter', 0x0a], ['Backspace', 0x08]]);

export function payloadFor(profile, key, shifted) {
  const mapping = (shifted && key.shifted) || key.id;
  const override = profile.overrides[mapping];
  return override ? parsePayload(override.format, override.value)
    : Uint8Array.of(controls.get(mapping) ?? mapping.charCodeAt(0));
}
