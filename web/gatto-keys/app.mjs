import { chooserOptions, findWriter } from './bluetooth.mjs';
import { createEventLog, formatClock, logLimit } from './event-log.mjs';
import { defaults, keyMapping, layouts, payloadFor, payloadLabels, rows, rowsForLayout, tickerTokens, validateProfile } from './profile.mjs';
import { encodeText, maxTextBytes } from './text.mjs';
import { createTicker } from './ticker.mjs';
import { createWriteQueue } from './write-queue.mjs';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('./sw.js', import.meta.url)).catch(error => {
    console.warn('Offline setup failed:', error);
  });
}

const byId = id => document.getElementById(id);
const connect = byId('connect');
const deviceChoice = byId('device-choice');
const deviceSelect = byId('device-select');
const showAll = byId('show-all');
const status = byId('status');
const keyboard = byId('keyboard');
const tabs = [...byId('tabs').querySelectorAll('[role="tab"]')];
const settingsFields = byId('settings-fields');
const settingsStatus = byId('settings-status');
const targetStatus = byId('target-status');
const service = byId('service');
const characteristic = byId('characteristic');
const mapping = byId('mapping');
const format = byId('format');
const payload = byId('payload');
const restoreKey = byId('restore-key');
const layout = byId('layout');
const theme = byId('theme');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const tickerEnabled = byId('ticker-enabled');
const tickerHex = byId('ticker-hex');
const tickerViewport = byId('key-ticker');
const ticker = createTicker(tickerViewport, byId('ticker-track'));
const textDraft = byId('text-draft');
const sendText = byId('send-text');
const textHint = byId('text-hint');
const textStatus = byId('text-status');
const logList = byId('event-log');
const log = createEventLog();
const storageKey = 'gatto-keys.profile.v1';
const recentKey = 'gatto-keys.recent-device.v1';
const unavailable = !window.isSecureContext
  ? 'Bluetooth needs HTTPS.'
  : !navigator.bluetooth ? 'Bluetooth unavailable. Try Android Chrome.' : '';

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

function renderText() {
  const connected = Boolean(session?.queue);
  sendText.disabled = true;
  try {
    const block = encodeText(textDraft.value);
    sendText.disabled = !connected || !block.byteLength || textSending;
    textHint.textContent = `${block.byteLength} / ${maxTextBytes} UTF-8 bytes${connected ? '.' : ' · Connect to send.'}`;
    return block;
  } catch (error) {
    textHint.textContent = error.message;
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

textDraft.addEventListener('input', () => {
  if (!textSending) textStatus.textContent = '';
  renderText();
});

byId('text-form').addEventListener('submit', event => {
  event.preventDefault();
  const current = session;
  const block = renderText();
  if (sendText.disabled) return;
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
    textStatus.textContent = 'Queue full. Text not sent.';
  } else if (session === current && queueFull) {
    queueFull = false;
    status.textContent = connectedMessage(current);
  }
  renderText();
});

function keyButton(label, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `key ${extraClass}`;
  button.textContent = label;
  return button;
}

const shift = keyButton('', 'key--shift');
const shiftingKeys = [];
let shiftMode = 'off';
let holdTimer;
let heldWith;

function setShift(mode) {
  shiftMode = mode;
  const shifted = mode !== 'off';
  shift.dataset.mode = mode;
  shift.setAttribute('aria-label', mode === 'locked' ? 'Shift locked' : 'Shift');
  shift.title = mode === 'locked' ? 'Shift locked. Tap to unlock.' : 'Shift. Hold to lock.';
  shift.setAttribute('aria-pressed', String(shifted));
  for (const { button, key } of shiftingKeys) {
    button.textContent = shifted ? key.shifted : key.id;
  }
}

function changeShift(mode) {
  setShift(mode);
  record('keyboard.shift', { active: mode !== 'off', locked: mode === 'locked' });
}

function stopShiftHold() {
  clearTimeout(holdTimer);
}

function startShiftHold(source) {
  stopShiftHold();
  heldWith = undefined;
  holdTimer = setTimeout(() => {
    heldWith = source;
    changeShift('locked');
  }, 500);
}

shift.addEventListener('pointerdown', event => {
  if (event.isPrimary && event.button === 0) startShiftHold('pointer');
});
for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) {
  shift.addEventListener(type, stopShiftHold);
}
shift.addEventListener('contextmenu', event => event.preventDefault());
shift.addEventListener('keydown', event => {
  if (event.key === ' ' && !event.repeat) startShiftHold('keyboard');
  if (event.key === 'Enter') heldWith = undefined;
});
shift.addEventListener('keyup', event => {
  if (event.key === ' ') stopShiftHold();
});
shift.addEventListener('click', event => {
  const source = event.detail ? 'pointer' : 'keyboard';
  if (heldWith === source) {
    heldWith = undefined;
    return;
  }
  changeShift(shiftMode === 'off' ? 'once' : 'off');
});

const buttons = new Map(rows.flat().map(key => {
  const button = keyButton(key.id, key.id === 'Space' ? 'key--space' : key.id === 'Enter' ? 'key--enter' : '');
  if (key.id === 'Backspace') {
    button.classList.add('key--backspace');
    button.textContent = '⌫';
    button.setAttribute('aria-label', 'Backspace');
  }
  if (key.shifted) shiftingKeys.push({ button, key });
  button.addEventListener('click', () => {
    const current = session;
    const canSend = Boolean(current?.queue);
    const shifted = shiftMode !== 'off';
    const markPress = profile.ticker
      ? ticker.append(tickerTokens(profile, key, shifted), canSend ? 'pending' : 'unsent')
      : undefined;
    if (!canSend) {
      record('send.skipped', { kind: 'key', reason: 'not-connected' });
      if (shiftMode === 'once') setShift('off');
      return;
    }
    const accepted = submitJob(current, 'key', [payloadFor(profile, key, shifted)],
      () => markPress?.('sent'),
      () => markPress?.('unconfirmed'));
    if (session !== current) return;
    if (!accepted) {
      markPress?.('unsent');
      queueFull = true;
      status.textContent = 'Write queue full. That tap was not sent; wait and try again.';
    } else {
      if (shiftMode === 'once') setShift('off');
      if (queueFull) status.textContent = connectedMessage(current);
      queueFull = false;
    }
  });
  return [key.id, button];
}));

for (const [id, label] of Object.entries(layouts)) layout.add(new Option(label, id));

function showLayout() {
  layout.value = profile.layout;
  keyboard.dataset.layout = profile.layout;
  const keyRows = rowsForLayout(profile.layout).map((keys, index) => {
    const row = document.createElement('div');
    row.className = 'key-row';
    if (index === 3) row.append(shift);
    row.append(...keys.map(({ id }) => buttons.get(id)));
    return row;
  });
  keyboard.replaceChildren(...keyRows);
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
  status.textContent = message;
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
  stopShiftHold();
  setShift('off');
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

for (const [key, label] of payloadLabels) mapping.add(new Option(label, key));

function showTarget() {
  service.value = profile.service;
  characteristic.value = profile.characteristic;
}

function showOverride() {
  const key = mapping.value;
  const spec = profile.overrides[key];
  const current = keyMapping(profile, key);
  byId('mapping-key').textContent = key;
  byId('mapping-value').textContent = current.format === 'ascii' ? JSON.stringify(current.value) : current.value;
  byId('mapping-format').textContent = `${current.format === 'ascii' ? 'Text' : 'Hex'} · ${current.custom ? 'Custom' : 'Default'}`;
  format.value = spec?.format ?? 'ascii';
  payload.value = spec?.value ?? '';
  restoreKey.disabled = !spec;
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
  applyProfile({ ...profile, theme: theme.value }, 'theme', 'Theme saved.');
  showTheme();
});

tickerEnabled.addEventListener('change', () => {
  applyProfile({ ...profile, ticker: tickerEnabled.checked }, 'ticker', 'Ticker setting saved.');
  showTickerSetting();
});

tickerHex.addEventListener('change', () => {
  applyProfile({ ...profile, tickerHex: tickerHex.checked }, 'ticker-format', 'Ticker format saved.');
  ticker.clear();
});

mapping.addEventListener('change', () => {
  showOverride();
  settingsStatus.textContent = '';
});

byId('key-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const key = mapping.value;
    const overrides = { ...profile.overrides, [key]: { format: format.value, value: payload.value } };
    applyProfile(validateProfile({ ...profile, overrides }), 'key-payload', `Saved payload for ${payloadLabels.get(key)}.`);
    showOverride();
  } catch (error) {
    record('settings.rejected', { setting: 'key-payload' });
    settingsStatus.textContent = error.message;
  }
});

restoreKey.addEventListener('click', () => {
  const overrides = { ...profile.overrides };
  delete overrides[mapping.value];
  applyProfile({ ...profile, overrides }, 'restore-key', 'Default payload restored for this key.');
  showOverride();
});

byId('reset').addEventListener('click', () => {
  applyProfile(defaults, 'reset', 'Default settings restored.');
  targetStatus.textContent = '';
  showAll.checked = false;
  showTarget();
  showOverride();
  showLayout();
  showTickerSetting();
  showTheme();
  ticker.clear();
});

showTarget();
showOverride();
showLayout();
showTickerSetting();
setShift('off');
renderConnection(unavailable || 'No device connected.');
showLocation();
void loadRecent(savedDevice());
