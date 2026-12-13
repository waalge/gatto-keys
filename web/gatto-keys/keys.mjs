function printables(normal, shifted) {
  return [...normal].map((id, index) => ({ id, shifted: shifted[index] }));
}

function control(id, hex, legend = id, label = id) {
  return { id, hex, legend, label };
}

// Physical key IDs are shared by all layouts. Hex values are the default
// bytes for non-printing keys; navigation uses standard terminal sequences.
export const keys = new Map([
  ...printables('`1234567890-=', '~!@#$%^&*()_+'),
  ...printables('qwertyuiop[]\\', 'QWERTYUIOP{}|'),
  ...printables("asdfghjkl;'", 'ASDFGHJKL:"'),
  ...printables('zxcvbnm,./', 'ZXCVBNM<>?'),
  { id: 'Shift', action: 'shift' },
  { id: 'Ctrl', action: 'ctrl', label: 'Control' },
  { id: 'Alt', action: 'alt', label: 'Alt' },
  { id: 'Fn', action: 'fn', label: 'Function layer' },
  { id: 'Symbols', action: 'symbols', legend: '?123' },
  control('Backspace', '08', '⌫'),
  control('Space', '20'),
  control('Enter', '0A', '↵'),
  control('Escape', '1B', 'Esc'),
  control('Tab', '09', '⇥'),
  control('Delete', '1B 5B 33 7E', 'Del'),
  control('Insert', '1B 5B 32 7E', 'Ins'),
  control('Home', '1B 5B 48'),
  control('End', '1B 5B 46'),
  control('PageUp', '1B 5B 35 7E', 'PgUp', 'Page Up'),
  control('PageDown', '1B 5B 36 7E', 'PgDn', 'Page Down'),
  control('ArrowLeft', '1B 5B 44', '←', 'Left Arrow'),
  control('ArrowUp', '1B 5B 41', '↑', 'Up Arrow'),
  control('ArrowDown', '1B 5B 42', '↓', 'Down Arrow'),
  control('ArrowRight', '1B 5B 43', '→', 'Right Arrow'),
  ...['4F 50', '4F 51', '4F 52', '4F 53', '5B 31 35 7E', '5B 31 37 7E',
    '5B 31 38 7E', '5B 31 39 7E', '5B 32 30 7E', '5B 32 31 7E',
    '5B 32 33 7E', '5B 32 34 7E'].map((suffix, i) => control(`F${i + 1}`, `1B ${suffix}`)),
].map(key => [key.id, key]));
