import { chooserOptions, findWriter } from './bluetooth.mjs';
import { defaults, payloadFor, payloadLabels, rows, validateProfile } from './profile.mjs';
import { createWriteQueue } from './write-queue.mjs';

const byId = id => document.getElementById(id);
const connect = byId('connect');
const showAll = byId('show-all');
const status = byId('status');
const keyboard = byId('keyboard');
const tabs = [byId('device-tab'), byId('keyboard-tab')];
const settingsFields = byId('settings-fields');
const settingsStatus = byId('settings-status');
const service = byId('service');
const characteristic = byId('characteristic');
const mapping = byId('mapping');
const format = byId('format');
const payload = byId('payload');
const restoreKey = byId('restore-key');
const storageKey = 'gatto-keys.profile.v1';
const unavailable = !window.isSecureContext
  ? 'Bluetooth needs an HTTPS page. A plain HTTP LAN address won’t work.'
  : !navigator.bluetooth ? 'Web Bluetooth is unavailable. Try Android Chrome.' : '';

let profile = defaults;
let session;
let shifted = false;
let queueFull = false;

function selectTab(selected, moveFocus = false) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !active;
  }
  if (moveFocus) selected.focus();
}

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

byId('goto-device').addEventListener('click', () => selectTab(tabs[0], true));

try {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) profile = validateProfile(JSON.parse(saved));
} catch {
  settingsStatus.textContent = 'Could not load saved settings. Using defaults.';
}

function keyButton(label, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `key ${extraClass}`;
  button.textContent = label;
  return button;
}

const shift = keyButton('Shift', 'key--shift');
const shiftingKeys = [];

function setShift(value) {
  shifted = value;
  shift.setAttribute('aria-pressed', String(shifted));
  for (const { button, key } of shiftingKeys) {
    button.textContent = shifted ? key.shifted : key.id;
  }
}

shift.addEventListener('click', () => {
  if (session?.queue) setShift(!shifted);
});

for (const [index, keys] of rows.entries()) {
  const row = document.createElement('div');
  row.className = 'key-row';
  if (index === 3) row.append(shift);
  for (const key of keys) {
    const button = keyButton(key.id, key.id === 'Space' ? 'key--space' : '');
    if (key.shifted) shiftingKeys.push({ button, key });
    button.addEventListener('click', () => {
      const current = session;
      if (!current?.queue) return;
      const accepted = current.queue.enqueue(payloadFor(profile, key, shifted));
      if (session !== current) return;
      if (!accepted) {
        queueFull = true;
        status.textContent = 'Write queue full. That tap was not sent; wait and try again.';
      } else {
        if (shifted) setShift(false);
        if (queueFull) status.textContent = connectedMessage(current);
        queueFull = false;
      }
    });
    row.append(button);
  }
  keyboard.append(row);
}

function connectedMessage(current) {
  return `Connected to ${current.device.name || 'BLE device'}.`;
}

function renderConnection(message) {
  const connected = Boolean(session?.queue);
  const connecting = Boolean(session) && !connected;
  status.textContent = message;
  connect.textContent = connected ? 'Disconnect' : connecting ? 'Connecting…' : 'Connect';
  connect.disabled = Boolean(unavailable) || connecting;
  keyboard.disabled = !connected;
  byId('keyboard-setup').hidden = connected;
  showAll.disabled = Boolean(unavailable) || Boolean(session);
  settingsFields.disabled = connecting;
  byId('indicator').dataset.connected = String(connected);
}

function endSession(current, message) {
  if (session !== current) return;
  current.queue?.close();
  session = undefined;
  current.device?.removeEventListener('gattserverdisconnected', current.onDisconnect);
  if (current.device?.gatt?.connected) current.device.gatt.disconnect();
  queueFull = false;
  setShift(false);
  renderConnection(message);
}

connect.addEventListener('click', async () => {
  if (session?.queue) {
    endSession(session, 'Disconnected. Pending taps cleared.');
    return;
  }
  if (session || unavailable) return;

  const current = {};
  const target = profile;
  session = current;
  renderConnection('Choose your BLE device…');
  try {
    // Call requestDevice directly from this tap, before any await.
    current.device = await navigator.bluetooth.requestDevice(chooserOptions(target.service, showAll.checked));
  } catch (error) {
    const message = error.name === 'NotFoundError'
      ? 'No device selected. Try Connect again or see Help if your device is missing.'
      : `Could not open the device chooser: ${error.message}`;
    endSession(current, message);
    return;
  }

  current.onDisconnect = () => {
    endSession(current, 'Device disconnected. Pending taps cleared.');
  };
  current.device.addEventListener('gattserverdisconnected', current.onDisconnect);
  renderConnection('Connecting and checking the configured service…');
  try {
    if (!current.device.gatt) throw new Error('The selected device has no GATT server.');
    const server = await current.device.gatt.connect();
    if (session !== current) return;
    const write = await findWriter(server, target);
    if (session !== current) return;
    current.queue = createWriteQueue(write, error => {
      endSession(current, `Write failed: ${error.message || 'Bluetooth error'}. Pending taps cleared. Reconnect to continue.`);
    });
    renderConnection(connectedMessage(current));
    if (tabs[0].getAttribute('aria-selected') === 'true') selectTab(tabs[1], true);
  } catch (error) {
    endSession(current, `Could not connect: ${error.message}`);
  }
});

for (const [key, label] of payloadLabels) mapping.add(new Option(label, key));

function showTarget() {
  service.value = profile.service;
  characteristic.value = profile.characteristic;
}

function showOverride() {
  const spec = profile.overrides[mapping.value];
  format.value = spec?.format ?? 'ascii';
  payload.value = spec?.value ?? '';
  restoreKey.disabled = !spec;
}

function applyProfile(next, success) {
  const targetChanged = next.service !== profile.service || next.characteristic !== profile.characteristic;
  profile = next;
  if (targetChanged && session) endSession(session, 'Target changed. Connect with the new settings.');
  try {
    localStorage.setItem(storageKey, JSON.stringify(profile));
    settingsStatus.textContent = success;
  } catch {
    settingsStatus.textContent = 'Applied for this page only. Could not save to browser storage.';
  }
}

byId('target-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const next = validateProfile({ ...profile, service: service.value, characteristic: characteristic.value });
    applyProfile(next, 'Target saved. Connect to use the configured device.');
    showTarget();
  } catch (error) {
    settingsStatus.textContent = error.message;
  }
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
    applyProfile(validateProfile({ ...profile, overrides }), `Saved payload for ${payloadLabels.get(key)}.`);
    showOverride();
  } catch (error) {
    settingsStatus.textContent = error.message;
  }
});

restoreKey.addEventListener('click', () => {
  const overrides = { ...profile.overrides };
  delete overrides[mapping.value];
  applyProfile({ ...profile, overrides }, 'Default payload restored for this key.');
  showOverride();
});

byId('reset').addEventListener('click', () => {
  applyProfile(defaults, 'Default target and key payloads restored.');
  showTarget();
  showOverride();
});

showTarget();
showOverride();
setShift(false);
renderConnection(unavailable || 'Disconnected. No device is connected.');
