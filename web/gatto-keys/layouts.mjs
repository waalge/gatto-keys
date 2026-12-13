import { keys } from './keys.mjs';

// A slot is a key ID or [key ID, relative width, optional Fn key ID].
// Widths are relative to the other keys on that row.
export const defaultLayout = 'hacker';
export const layouts = {
  hacker: {
    label: 'US QWERTY — Compact with navigation strip',
    navigation: ['Home', 'End', ['PageUp', 1.2], ['PageDown', 1.2],
      'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'],
    controls: ['Escape', 'Tab', 'Ctrl', 'Alt', 'Fn', ['Delete', 1, 'Insert']],
    rows: [
      [...'qwertyuiop'],
      [...'asdfghjkl'],
      [...'zxcvbnm,.', ['Backspace', 1.35, 'Delete']],
    ],
    symbols: [
      [...'1234567890'].map((id, i) => [id, 1, `F${i + 1}`]),
      ['`', ['-', 1, 'F11'], ['=', 1, 'F12'], '[', ']', '\\'],
      [';', "'", ',', '.', '/', ['Backspace', 1, 'Delete']],
    ],
    bottom: [['Shift', 1.4], ['Symbols', 1.6], ['Space', 5.3], ['Enter', 1.7]],
  },
};

function resolveRow(row) {
  return row.map(slot => {
    const [id, width = 1, fnId] = Array.isArray(slot) ? slot : [slot];
    const key = keys.get(id);
    const fn = keys.get(fnId);
    if (!key) throw new Error(`Unknown key in layout: ${id}`);
    if (!Number.isFinite(width) || width <= 0) throw new Error(`Invalid width for key: ${id}`);
    if (fnId !== undefined && (!fn || fn.action || key.action)) throw new Error(`Invalid Fn key for: ${id}`);
    return { key, width, fn };
  });
}

export function resolveLayout(id) {
  if (!Object.hasOwn(layouts, id)) throw new Error(`Unknown keyboard layout: ${id}`);
  const { rows, navigation = [], controls = [], symbols = [], bottom = [] } = layouts[id];
  return {
    rows: rows.map(resolveRow),
    symbols: symbols.map(resolveRow),
    navigation: resolveRow(navigation),
    controls: resolveRow(controls),
    bottom: resolveRow(bottom),
  };
}
