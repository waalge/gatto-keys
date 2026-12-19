function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

const actionIcons = new URL('./action-icons.svg', import.meta.url);
const svgNamespace = 'http://www.w3.org/2000/svg';

function iconButton(icon, label, type = 'button', className = '') {
  const button = element('button', '', `icon-button ${className}`.trim());
  button.type = type;
  button.title = label;
  button.setAttribute('aria-label', label);
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svgNamespace, 'use');
  use.setAttribute('href', `${actionIcons.href}#${icon}`);
  svg.append(use);
  button.append(svg);
  return button;
}

export function createMappingTable(body, filter, empty, { save, restore }) {
  const entries = new Map();

  function showMatches() {
    const query = filter.value.trim().toLowerCase().replace(/\s+/g, ' ');
    let found = false;
    for (const { row, mapping } of entries.values()) {
      row.hidden = ![mapping.id, mapping.label, mapping.hex].some(value => value.toLowerCase().includes(query));
      found ||= !row.hidden;
    }
    empty.hidden = found;
  }
  filter.addEventListener('input', showMatches);

  function createRow({ id, label }) {
    const row = element('tr');
    const name = element('th', label);
    name.scope = 'row';
    const cell = element('td');
    const readout = element('div', '', 'mapping-readout');
    const code = element('code');
    const custom = element('span', 'Custom', 'mapping-custom');
    const value = element('div');
    value.append(code, custom);
    const actions = element('div', '', 'mapping-actions');
    const edit = iconButton('edit', `Edit ${label}`);
    const reset = element('button', 'Reset');
    reset.type = 'button';
    reset.setAttribute('aria-label', `Reset mapping for ${label}`);
    reset.title = `Reset mapping for ${label}`;
    actions.append(edit, reset);
    readout.append(value, actions);

    const form = element('form', '', 'mapping-editor');
    form.autocomplete = 'off';
    form.hidden = true;
    const input = element('input');
    input.type = 'text';
    input.required = true;
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('aria-label', `Hex bytes for ${label}`);
    input.setAttribute('aria-describedby', 'mapping-help');
    const saveButton = iconButton('save', `Save mapping for ${label}`, 'submit', 'primary');
    const cancel = iconButton('cancel', `Cancel editing ${label}`);
    form.append(input, saveButton, cancel);
    cell.append(readout, form);
    row.append(name, cell);

    function closeEditor() {
      input.setCustomValidity('');
      form.hidden = true;
      readout.hidden = false;
    }

    const entry = { row, code, custom, reset, closeEditor };
    edit.addEventListener('click', () => {
      input.value = entry.mapping.hex;
      form.hidden = false;
      readout.hidden = true;
      input.focus();
      input.select();
    });
    cancel.addEventListener('click', () => {
      closeEditor();
      edit.focus();
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        save(id, input.value);
        closeEditor();
        (row.hidden ? filter : edit).focus();
      } catch (error) {
        input.setCustomValidity(error.message);
        input.reportValidity();
      }
    });
    reset.addEventListener('click', () => {
      restore(id);
      (row.hidden ? filter : edit).focus();
    });
    return entry;
  }

  return function showMappings(mappings, { resetEditors = false } = {}) {
    for (const mapping of mappings) {
      const entry = entries.get(mapping.id) ?? createRow(mapping);
      entries.set(mapping.id, entry);
      entry.mapping = mapping;
      entry.code.textContent = mapping.hex;
      entry.custom.hidden = entry.reset.hidden = !mapping.custom;
      if (resetEditors) entry.closeEditor();
      body.append(entry.row);
    }
    showMatches();
  };
}
