import { chooserOptions, findWriter } from './bluetooth.mjs';
import { createEventLog, formatClock, logLimit } from './event-log.mjs';
import { layouts, resolveLayout } from './layouts.mjs';
import { createMappingTable } from './mapping-table.mjs';
import { defaults, keyMappingsInHexOrder, keyStroke, payloadLabels, validateProfile } from './profile.mjs';
import { maxTextBytes, maxWriteBytes, prepareText } from './text.mjs';
import { createTicker } from './ticker.mjs';
import { checkForUpdate } from './update.mjs';
import { createWriteQueue } from './write-queue.mjs';

const byId = id => document.getElementById(id);
const serviceWorker = navigator.serviceWorker;
if (serviceWorker) {
  const register = () => serviceWorker.register(new URL('./sw.js', import.meta.url));
  const registration = register().catch(error => {
    console.warn('Offline setup failed:', error);
  });

  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) {
    const button = byId('check-update');
    const feedback = byId('update-status');
    byId('app-update').hidden = false;
    button.addEventListener('click', async () => {
      button.disabled = true;
      feedback.textContent = 'Checking for updates…';
      try {
        const currentRegistration = (await registration) ?? await register();
        const available = await checkForUpdate(currentRegistration);
        feedback.textContent = available
          ? 'Update downloaded. Close all Gatto Keys tabs and app windows, then reopen the app.'
          : 'No update found.';
      } catch (error) {
        console.warn('Update check failed:', error);
        feedback.textContent = 'Could not check for updates. Check your internet connection and try again.';
      } finally {
        button.disabled = false;
      }
    });
  }
}

const connect = byId('connect');
const deviceChoice = byId('device-choice');
const deviceSelect = byId('device-select');
const showAll = byId('show-all');
const status = byId('status');
const supportHeading = byId('supported-devices');
const keyboardNavigation = byId('keyboard-navigation');
const typingRows = byId('typing-rows');
const typingBottom = byId('typing-bottom');
const tabs = [...byId('tabs').querySelectorAll('[role="tab"]')];
const settingsFields = byId('settings-fields');
const appearanceFields = byId('appearance-fields');
const settingsStatus = byId('settings-status');
const appearanceStatus = byId('appearance-status');
const resetMappings = byId('reset-mappings');
const targetStatus = byId('target-status');
const service = byId('service');
const characteristic = byId('characteristic');
const layout = byId('layout');
const theme = byId('theme');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const tickerEnabled = byId('ticker-enabled');
const tickerHex = byId('ticker-hex');
const tickerViewport = byId('key-ticker');
const ticker = createTicker(tickerViewport, byId('ticker-track'));
const textDraft = byId('text-draft');
const textForm = byId('text-form');
const textEncoding = byId('text-encoding');
const base32Options = byId('base32-options');
const base32Variant = byId('base32-variant');
const sendText = byId('send-text');
const textHint = byId('text-hint');
const textStatus = byId('text-status');
const logList = byId('event-log');
const log = createEventLog();
const storageKey = 'gatto-keys.profile.v1';
const recentKey = 'gatto-keys.recent-device.v1';
const unsupported = window.isSecureContext && !navigator.bluetooth;
const unavailable = !window.isSecureContext
  ? 'Bluetooth needs HTTPS.'
  : unsupported ? '[Not Supported]' : '';

let profile = defaults;
let session;
let recentDevice;
let queueFull = false;
let textSending = false;
let sessionNumber = 0;
let jobNumber = 0;

function record(event, details) {
  const entry = log.record(event, details);
  const item = document.createElement('li');
  const clock = document.createElement('time');
  clock.dateTime = entry.timestamp;
  clock.textContent = formatClock(entry.timestamp);
  const info = Object.entries(entry.details).map(([key, value]) => `${key}=${value}`).join(' · ');
  item.append(clock, event, info ? ` · ${info}` : '');
  logList.prepend(item);
  if (logList.children.length > logLimit) logList.lastElementChild.remove();
}

record('app.opened', { bluetoothAvailable: !unavailable });

byId('download-log').addEventListener('click', () => {
  record('log.export_requested');
  const blob = new Blob([log.toJSONL()], { type: 'application/x-ndjson;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `gatto-keys-${new Date().toISOString().replaceAll(':', '-')}.jsonl`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function renderTab(selected, moveFocus = false) {
  if (selected.getAttribute('aria-selected') !== 'true') {
    record('tab.selected', { tab: selected.getAttribute('aria-label') });
  }
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !active;
  }
  if (moveFocus) selected.focus();
}

function selectTab(selected, moveFocus = false) {
  renderTab(selected, moveFocus);
  const hash = `#${selected.id.slice(0, -4)}`;
  if (location.hash !== hash) history.pushState(null, '', hash);
}

function showLocation() {
  if (location.hash === `#${supportHeading.id}`) {
    renderTab(byId('help-tab'));
    supportHeading.focus({ preventScroll: true });
    supportHeading.scrollIntoView();
    return;
  }
  const tab = tabs.find(tab => tab.id === `${location.hash.slice(1)}-tab`);
  renderTab(tab ?? byId(savedDevice() ? 'keyboard-tab' : 'device-tab'));
}

window.addEventListener('hashchange', showLocation);

for (const tab of tabs) tab.addEventListener('click', () => selectTab(tab));

byId('tabs').addEventListener('keydown', event => {
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  let next;
  switch (event.key) {
    case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
    case 'ArrowRight': next = (index + 1) % tabs.length; break;
    case 'Home': next = 0; break;
    case 'End': next = tabs.length - 1; break;
    default: return;
  }
  event.preventDefault();
  selectTab(tabs[next], true);
});

try {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) profile = validateProfile(JSON.parse(saved));
} catch {
  record('settings.load_failed');
  settingsStatus.textContent = 'Could not load saved settings. Using defaults.';
}
showTheme();

function renderText({ reportError = false } = {}) {
  const connected = Boolean(session?.queue);
  const encoding = textEncoding.value;
  const plain = encoding === 'text';
  base32Options.hidden = encoding !== 'b32';
  textDraft.spellcheck = plain;
  textDraft.setAttribute('autocapitalize', plain ? 'sentences' : 'none');
  textDraft.placeholder = plain ? 'Type or paste text' : 'Type or paste encoded input';
  sendText.disabled = !connected || textSending || !(plain ? textDraft.value : textDraft.value.trim());
  try {
    const block = prepareText(textDraft.value, encoding, base32Variant.value);
    sendText.disabled ||= !block.byteLength;
    textHint.textContent = `${block.byteLength} / ${maxTextBytes} ${plain ? 'UTF-8' : 'decoded'} bytes${connected ? '.' : ' · Connect to send.'}`;
    return block;
  } catch (error) {
    textHint.textContent = connected ? 'Input will be checked on send.' : 'Connect to send.';
    if (reportError) {
      textDraft.setAttribute('aria-invalid', 'true');
      textStatus.textContent = error.message;
    }
  }
}

function submitJob(current, kind, chunks, onComplete, onDiscard) {
  const tag = { session: current.id, job: ++jobNumber, kind };
  record('send.requested', {
    ...tag,
    bytes: chunks.reduce((total, chunk) => total + chunk.length, 0),
    writes: chunks.length,
  });
  const accepted = current.queue.enqueueBatch(chunks, {
    tag,
    onComplete() {
      record('send.completed', tag);
      onComplete?.();
    },
    onDiscard(reason, acknowledged) {
      record('send.discarded', { ...tag, reason, acknowledged });
      onDiscard?.(acknowledged);
    },
  });
  if (!accepted) record('send.rejected', { ...tag, reason: 'queue-full' });
  return accepted;
}

function onTextInput() {
  textDraft.removeAttribute('aria-invalid');
  if (!textSending) textStatus.textContent = '';
  renderText();
}
textDraft.addEventListener('input', onTextInput);
textEncoding.addEventListener('change', onTextInput);
base32Variant.addEventListener('change', onTextInput);

textForm.addEventListener('submit', event => {
  event.preventDefault();
  const current = session;
  if (!current?.queue || textSending) return;
  const block = renderText({ reportError: true });
  if (!block?.byteLength) return;
  textDraft.removeAttribute('aria-invalid');
  const { chunks, byteLength } = block;
  textSending = true;
  textStatus.textContent = 'Sending…';
  const accepted = submitJob(current, 'text', chunks, () => {
    textSending = false;
    textStatus.textContent = `Sent ${byteLength} bytes.`;
    renderText();
  }, acknowledged => {
    textSending = false;
    textStatus.textContent = `Interrupted: ${acknowledged}/${chunks.length} writes confirmed. No automatic retry.`;
    renderText();
  });
  if (!accepted) {
    textSending = false;
    textStatus.textContent = 'Queue full. Nothing sent.';
  } else if (session === current && queueFull) {
    queueFull = false;
    status.textContent = connectedMessage(current);
  }
  renderText();
});

function keyButton(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'key';
  button.textContent = label;
  return button;
}

let shiftButtons = [];
let modifierButtons = [];
let keyFaces = [];
const modifiers = { ctrl: false, alt: false, fn: false };
let symbolsMode = false;
let visibleLayer;
let layerRows;
let shiftMode = 'off';
let holdTimer;
let heldWith;

function setShift(mode) {
  shiftMode = mode;
  const shifted = mode !== 'off';
  for (const button of shiftButtons) {
    button.dataset.mode = mode;
    button.setAttribute('aria-label', mode === 'locked' ? 'Shift locked' : 'Shift');
    button.title = mode === 'locked' ? 'Shift locked. Tap to unlock.' : 'Shift. Hold to lock.';
    button.setAttribute('aria-pressed', String(shifted));
  }
  refreshKeys();
}

function refreshKeys() {
  const layer = layerRows.symbols.length && (symbolsMode || modifiers.fn) ? 'symbols' : 'letters';
  if (layer !== visibleLayer) {
    typingRows.replaceChildren(...layerRows[layer]);
    visibleLayer = layer;
  }
  for (const { button, action } of modifierButtons) {
    if (action === 'symbols') {
      const letters = layer === 'symbols';
      button.textContent = letters ? 'ABC' : '?123';
      button.title = letters ? 'Show letters' : 'Show numbers and punctuation';
      button.setAttribute('aria-label', `${button.textContent} — ${button.title}`);
    } else {
      button.setAttribute('aria-pressed', String(modifiers[action]));
    }
  }
  for (const entry of keyFaces) {
    const { button, face, hint, key, fn } = entry;
    const active = modifiers.fn && fn ? fn : key;
    const shifted = shiftMode !== 'off' && active.shifted;
    const legend = shifted || active.legend || active.id;
    entry.active = active;
    face.textContent = legend;
    button.classList.toggle('key--word', legend.length > 1);
    button.classList.toggle('key--special', Boolean(active.hex));
    const label = active.label || legend;
    button.setAttribute('aria-label', label);
    button.title = !modifiers.fn && fn ? `${label} · Fn: ${fn.label || fn.id}` : label;
    hint.textContent = active.shifted && !/^[a-z]$/.test(active.id) ? (shifted ? active.id : active.shifted) : '';
    hint.hidden = !hint.textContent;
  }
}

function resetModifiers() {
  stopShiftHold();
  heldWith = undefined;
  modifiers.ctrl = modifiers.alt = modifiers.fn = false;
  symbolsMode = false;
  setShift('off');
}

function consumeModifiers() {
  const changed = modifiers.ctrl || modifiers.alt;
  modifiers.ctrl = modifiers.alt = false;
  if (shiftMode === 'once') setShift('off');
  else if (changed) refreshKeys();
}

function changeShift(mode) {
  setShift(mode);
  record('keyboard.shift', { active: mode !== 'off', locked: mode === 'locked' });
}

function stopShiftHold() {
  clearTimeout(holdTimer);
}

function startShiftHold(button, source) {
  stopShiftHold();
  heldWith = undefined;
  holdTimer = setTimeout(() => {
    heldWith = { button, source };
    changeShift('locked');
  }, 500);
}

function createShiftButton() {
  const button = keyButton('');
  button.classList.add('key--shift', 'key--special');
  button.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) startShiftHold(button, 'pointer');
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) {
    button.addEventListener(type, stopShiftHold);
  }
  button.addEventListener('contextmenu', event => event.preventDefault());
  button.addEventListener('keydown', event => {
    if (event.key === ' ' && !event.repeat) startShiftHold(button, 'keyboard');
    if (event.key === 'Enter') heldWith = undefined;
  });
  button.addEventListener('keyup', event => {
    if (event.key === ' ') stopShiftHold();
  });
  button.addEventListener('click', event => {
    const source = event.detail ? 'pointer' : 'keyboard';
    const wasHeld = heldWith?.button === button && heldWith.source === source;
    heldWith = undefined;
    if (!wasHeld) changeShift(shiftMode === 'off' ? 'once' : 'off');
  });
  shiftButtons.push(button);
  return button;
}

function createKeyButton({ key, fn }) {
  if (key.action === 'shift') return createShiftButton();
  const button = keyButton(key.legend || key.id);
  if (key.action) {
    button.classList.add('key--special', 'key--word');
    if (key.label) {
      button.setAttribute('aria-label', key.label);
      button.title = key.label;
    }
    modifierButtons.push({ button, action: key.action });
    button.addEventListener('click', () => {
      if (key.action === 'symbols') {
        symbolsMode = visibleLayer !== 'symbols';
        modifiers.fn = false;
      } else {
        modifiers[key.action] = !modifiers[key.action];
      }
      refreshKeys();
    });
    return button;
  }
  const face = document.createElement('span');
  const hint = document.createElement('span');
  hint.className = 'key-hint';
  hint.setAttribute('aria-hidden', 'true');
  button.replaceChildren(face, hint);
  const entry = { button, face, hint, key, fn };
  keyFaces.push(entry);
  button.addEventListener('click', () => {
    const current = session;
    const canSend = Boolean(current?.queue);
    const { bytes, tokens } = keyStroke(profile, entry.active, { ...modifiers, shift: shiftMode !== 'off' });
    const markPress = profile.ticker
      ? ticker.append(tokens, canSend ? 'pending' : 'unsent')
      : undefined;
    if (!canSend) {
      record('send.skipped', { kind: 'key', reason: 'not-connected' });
      consumeModifiers();
      return;
    }
    const chunks = bytes.length <= maxWriteBytes ? [bytes]
      : [bytes.subarray(0, maxWriteBytes), bytes.subarray(maxWriteBytes)];
    const accepted = submitJob(current, 'key', chunks,
      () => markPress?.('sent'),
      () => markPress?.('unconfirmed'));
    if (session !== current) return;
    if (!accepted) {
      markPress?.('unsent');
      queueFull = true;
      status.textContent = 'Write queue full. That tap was not sent; wait and try again.';
    } else {
      consumeModifiers();
      if (queueFull) status.textContent = connectedMessage(current);
      queueFull = false;
    }
  });
  return button;
}

for (const [id, { label }] of Object.entries(layouts)) layout.add(new Option(label, id));

function createKeyRow(slots) {
  const row = document.createElement('div');
  row.className = 'key-row';
  row.style.gridTemplateColumns = slots.map(({ width }) => `minmax(0, ${width}fr)`).join(' ');
  row.append(...slots.map(createKeyButton));
  return row;
}

function showLayout() {
  layout.value = profile.layout;
  shiftButtons = [];
  modifierButtons = [];
  keyFaces = [];
  const { rows, symbols, bottom, navigation, controls } = resolveLayout(profile.layout);
  const topRows = [navigation, controls].filter(row => row.length);
  keyboardNavigation.hidden = !topRows.length;
  keyboardNavigation.replaceChildren(...topRows.map(createKeyRow));
  typingBottom.replaceChildren(...(bottom.length ? [createKeyRow(bottom)] : []));
  layerRows = { letters: rows.map(createKeyRow), symbols: symbols.map(createKeyRow) };
  visibleLayer = undefined;
  resetModifiers();
}

function showTickerSetting() {
  tickerEnabled.checked = profile.ticker;
  tickerHex.checked = profile.tickerHex;
  tickerHex.disabled = !profile.ticker;
  tickerViewport.hidden = !profile.ticker;
  if (!profile.ticker) ticker.clear();
}

function showTheme() {
  theme.value = profile.theme;
  const dark = profile.theme === 'system' ? systemTheme.matches : profile.theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  byId('favicon').href = byId(dark ? 'logo-night' : 'logo-day').src;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
}

systemTheme.addEventListener('change', () => {
  if (profile.theme === 'system') showTheme();
});

const sameTarget = (a, b) => a?.service === b.service && a?.characteristic === b.characteristic;

function showRecent(device) {
  recentDevice = device;
  byId('recent-device').textContent = device ? `${device.name || 'Unnamed device'} (last used)` : '';
  deviceSelect.value = device ? 'recent' : 'new';
  deviceChoice.hidden = !device || Boolean(session);
}

function savedDevice() {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey));
    if (typeof saved?.id === 'string' && sameTarget(saved, profile)) return saved;
  } catch {
    // The chooser works without local storage.
  }
}

async function loadRecent(saved) {
  if (!saved || unavailable || typeof navigator.bluetooth.getDevices !== 'function') return;
  try {
    const devices = await navigator.bluetooth.getDevices();
    const device = devices.find(device => device.id === saved.id);
    if (!session && !recentDevice && device && sameTarget(saved, profile)) showRecent(device);
    record('device.remembered', { available: Boolean(device) });
  } catch {
    record('device.lookup_failed');
    // Reconnect is optional; the chooser still works without a remembered device.
  }
}

function connectedMessage(current) {
  return `Connected to ${current.device.name || 'BLE device'}.`;
}

function renderConnection(message, failed = false) {
  const connected = Boolean(session?.queue);
  const connecting = Boolean(session) && !connected;
  if (unsupported) {
    const link = document.createElement('a');
    link.href = `#${supportHeading.id}`;
    link.textContent = message;
    link.title = supportHeading.textContent;
    status.replaceChildren(link);
  } else {
    status.textContent = message;
  }
  const connectLabel = connected ? 'Disconnect Bluetooth' : connecting ? 'Connecting via Bluetooth' : 'Connect via Bluetooth';
  const state = connected ? 'connected' : connecting ? 'pending'
    : unavailable || failed ? 'unavailable' : 'disconnected';
  connect.setAttribute('aria-label', connectLabel);
  connect.setAttribute('aria-busy', String(connecting));
  connect.title = connectLabel;
  connect.dataset.state = state;
  connect.disabled = Boolean(unavailable) || connecting;
  deviceChoice.hidden = !recentDevice || Boolean(session);
  showAll.disabled = Boolean(unavailable) || Boolean(session);
  byId('target-fields').disabled = connecting;
  settingsFields.disabled = connecting;
  appearanceFields.disabled = connecting;
  byId('indicator').dataset.state = state;
  renderText();
}

function endSession(current, message, reason) {
  if (session !== current) return;
  session = undefined;
  record('connection.ended', { session: current.id, reason });
  current.queue?.close(reason);
  current.device?.removeEventListener('gattserverdisconnected', current.onDisconnect);
  if (current.device?.gatt?.connected) current.device.gatt.disconnect();
  queueFull = false;
  resetModifiers();
  renderConnection(message, ['picker-error', 'connection-error', 'write-failure'].includes(reason));
}

connect.addEventListener('click', async () => {
  if (session?.queue) {
    endSession(session, 'Disconnected. Pending sends cleared.', 'user-disconnect');
    return;
  }
  if (session || unavailable) return;

  const current = { id: ++sessionNumber };
  const target = profile;
  const useRecent = recentDevice && deviceSelect.value === 'recent';
  session = current;
  record('connection.requested', { session: current.id, source: useRecent ? 'remembered' : 'picker' });
  renderConnection(useRecent ? 'Connecting…' : 'Choose a device…');
  try {
    if (!useRecent) record('picker.opened', { session: current.id, showAll: showAll.checked });
    // Call requestDevice directly from this tap, before any await.
    current.device = useRecent ? recentDevice
      : await navigator.bluetooth.requestDevice(chooserOptions(target.service, showAll.checked));
  } catch (error) {
    const noSelection = error.name === 'NotFoundError';
    record(noSelection ? 'picker.no_selection' : 'picker.failed', { session: current.id, error: error.name });
    const message = noSelection
      ? 'No device selected.'
      : `Could not open the device chooser: ${error.message}`;
    endSession(current, message, noSelection ? 'no-selection' : 'picker-error');
    return;
  }

  if (!useRecent) record('picker.selected', { session: current.id });
  current.onDisconnect = () => {
    endSession(current, 'Device disconnected. Pending sends cleared.', 'device-disconnect');
  };
  current.device.addEventListener('gattserverdisconnected', current.onDisconnect);
  renderConnection('Connecting…');
  try {
    if (!current.device.gatt) throw new Error('The selected device has no GATT server.');
    const server = await current.device.gatt.connect();
    if (session !== current) return;
    record('gatt.connected', { session: current.id });
    const write = await findWriter(server, target);
    if (session !== current) return;
    current.queue = createWriteQueue(async (bytes, tag, chunk) => {
      const details = { ...tag, chunk, bytes: bytes.length };
      record('write.started', details);
      try {
        await write(bytes);
        record('write.acknowledged', details);
      } catch (error) {
        record('write.failed', { ...details, error: error.name });
        throw error;
      }
    }, error => {
      endSession(current, `Write failed: ${error.message || 'Bluetooth error'}. Pending sends cleared. Reconnect to continue.`, 'write-failure');
    });
    record('connection.ready', { session: current.id });
    showRecent(current.device);
    try {
      const { service, characteristic } = target;
      localStorage.setItem(recentKey, JSON.stringify({ id: current.device.id, service, characteristic }));
    } catch {
      record('device.remember_failed');
      // The last device remains available until this page closes.
    }
    renderConnection(connectedMessage(current));
    if (byId('device-tab').getAttribute('aria-selected') === 'true') selectTab(byId('keyboard-tab'), true);
  } catch (error) {
    if (useRecent) deviceSelect.value = 'new';
    record('connection.failed', { session: current.id, error: error.name });
    endSession(current, `Could not connect: ${error.message}`, 'connection-error');
  }
});

deviceSelect.addEventListener('change', () => record('device.choice_changed', { choice: deviceSelect.value }));
showAll.addEventListener('change', () => {
  if (showAll.checked) deviceSelect.value = 'new';
  record('picker.filter_changed', { showAll: showAll.checked });
});
byId('bluetooth-options').addEventListener('toggle', event => {
  record('device.options_toggled', { open: event.currentTarget.open });
});

const showMappings = createMappingTable(byId('mapping-rows'), byId('mapping-filter'), byId('mapping-empty'), {
  save(key, value) {
    try {
      const overrides = { ...profile.overrides, [key]: { format: 'hex', value } };
      applyProfile(validateProfile({ ...profile, overrides }), 'key-payload', `Saved bytes for ${payloadLabels.get(key)}.`);
      renderMappings();
    } catch (error) {
      record('settings.rejected', { setting: 'key-payload' });
      throw error;
    }
  },
  restore(key) {
    const overrides = { ...profile.overrides };
    delete overrides[key];
    applyProfile({ ...profile, overrides }, 'restore-key', `Restored default bytes for ${payloadLabels.get(key)}.`);
    renderMappings();
  },
});

function renderMappings(options) {
  resetMappings.disabled = Object.keys(profile.overrides).length === 0;
  showMappings(keyMappingsInHexOrder(profile), options);
}

resetMappings.addEventListener('click', () => {
  if (!window.confirm('Reset all key mappings to their defaults? Other settings will not change.')) return;
  applyProfile({ ...profile, overrides: defaults.overrides }, 'reset-mappings', 'Default key mappings restored.');
  renderMappings({ resetEditors: true });
  byId('mapping-heading').focus({ preventScroll: true });
});

function showTarget() {
  service.value = profile.service;
  characteristic.value = profile.characteristic;
}

function applyProfile(next, setting, success, feedback = settingsStatus) {
  const targetChanged = !sameTarget(next, profile);
  profile = next;
  if (targetChanged) {
    showRecent(undefined);
    if (session) endSession(session, 'Target changed. Reconnect.', 'target-changed');
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(profile));
    record('settings.saved', { setting, targetChanged });
    feedback.textContent = success;
  } catch {
    record('settings.storage_failed', { setting });
    feedback.textContent = 'Applied for this page only. Could not save to browser storage.';
  }
}

byId('target-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const next = validateProfile({ ...profile, service: service.value, characteristic: characteristic.value });
    applyProfile(next, 'target', 'Target saved.', targetStatus);
    showTarget();
  } catch (error) {
    record('settings.rejected', { setting: 'target' });
    targetStatus.textContent = error.message;
  }
});

layout.addEventListener('change', () => {
  applyProfile({ ...profile, layout: layout.value }, 'layout', 'Keyboard layout saved.');
  showLayout();
});

theme.addEventListener('change', () => {
  applyProfile({ ...profile, theme: theme.value }, 'theme', 'Theme saved.', appearanceStatus);
  showTheme();
});

tickerEnabled.addEventListener('change', () => {
  applyProfile({ ...profile, ticker: tickerEnabled.checked }, 'ticker', 'Ticker setting saved.', appearanceStatus);
  showTickerSetting();
});

tickerHex.addEventListener('change', () => {
  applyProfile({ ...profile, tickerHex: tickerHex.checked }, 'ticker-format', 'Ticker format saved.', appearanceStatus);
  ticker.clear();
});

byId('reset').addEventListener('click', () => {
  if (!window.confirm('Reset all app settings, including custom key mappings and the Bluetooth target?')) return;
  applyProfile(defaults, 'reset', 'Default settings restored.', appearanceStatus);
  targetStatus.textContent = '';
  settingsStatus.textContent = '';
  showAll.checked = false;
  showTarget();
  renderMappings({ resetEditors: true });
  showLayout();
  showTickerSetting();
  showTheme();
  ticker.clear();
});

showTarget();
renderMappings();
showLayout();
showTickerSetting();
renderConnection(unavailable || 'No device connected.');
showLocation();
void loadRecent(savedDevice());
