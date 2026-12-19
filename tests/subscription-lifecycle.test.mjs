import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DeviceSession } from '../src/bluetooth.ts';
import { clearSubscriptions, reserveSubscription } from '../src/devices/subscription-reservations.ts';

function fixture() {
  const device = Object.assign(new EventTarget(), { id: 'device' });
  device.gatt = { connected: false, async connect() { this.connected = true; return this; }, disconnect() { this.connected = false; } };
  const session = new DeviceSession(() => {});
  const characteristic = Object.assign(new EventTarget(), { properties: {}, uuid: 'test' });
  return { device, session, characteristic };
}

test('late start is stopped before a replacement starts and listeners remain isolated', async () => {
  const { device, session, characteristic } = fixture();
  const start = Promise.withResolvers();
  const stop = Promise.withResolvers();
  const calls = [];
  let count = 0;
  characteristic.startNotifications = () => { calls.push('start'); return ++count === 1 ? start.promise : Promise.resolve(); };
  characteristic.stopNotifications = () => { calls.push('stop'); return calls.filter(x => x === 'stop').length === 1 ? stop.promise : Promise.resolve(); };
  await session.connect(device);
  let received = 0;
  const listener = () => received++;
  const old = session.subscribe(characteristic, listener);
  await Promise.resolve();
  session.disconnect();
  await session.connect(device);
  const replacement = session.subscribe(characteristic, listener);
  start.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['start', 'stop']);
  characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
  assert.equal(received, 1);
  stop.resolve();
  assert.equal(await old, null);
  const unsubscribe = await replacement;
  assert.deepEqual(calls, ['start', 'stop', 'start']);
  await unsubscribe();
  await unsubscribe();
  assert.deepEqual(calls, ['start', 'stop', 'start', 'stop']);
  characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
  assert.equal(received, 1);
});

test('failed and duplicate starts clean up without affecting active subscriptions', async () => {
  const { device, session, characteristic } = fixture();
  let fail = true;
  characteristic.startNotifications = async () => { if (fail) throw new Error('failed'); };
  characteristic.stopNotifications = async () => {};
  await session.connect(device);
  let count = 0;
  const listener = () => count++;
  await assert.rejects(session.subscribe(characteristic, listener), /failed/);
  fail = false;
  const unsubscribe = await session.subscribe(characteristic, listener);
  await assert.rejects(session.subscribe(characteristic, listener), /already active/);
  characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
  assert.equal(count, 1);
  await unsubscribe();
});

test('reservations released after reconnect do not change the new connection count', () => {
  const runtime = { subscriptions: 0 };
  const old = reserveSubscription(runtime);
  clearSubscriptions(runtime);
  const current = reserveSubscription(runtime);
  old(); old();
  assert.equal(runtime.subscriptions, 1);
  current(); current();
  assert.equal(runtime.subscriptions, 0);
});
