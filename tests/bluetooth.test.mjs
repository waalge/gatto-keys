import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooserOptions, DeviceSession, hex, lookup, parseHex, properties, uuid } from '../src/bluetooth.ts';
import { createDemo } from '../src/demo.ts';

const custom = 'a8a00001-27a3-4e0d-9225-6bb821b00100';

test('characteristic properties cover all Web Bluetooth flags', () => {
  assert.deepEqual(properties, ['broadcast', 'read', 'writeWithoutResponse', 'write', 'notify', 'indicate', 'authenticatedSignedWrites', 'reliableWrite', 'writableAuxiliaries']);
});

test('normalizes UUIDs and preserves SIG distinctions', () => {
  assert.equal(uuid('0x180F'), '0000180f-0000-1000-8000-00805f9b34fb');
  assert.equal(uuid('12345678'), '12345678-0000-1000-8000-00805f9b34fb');
  assert.equal(lookup('180f', 'service').id, 'org.bluetooth.service.battery_service');
  assert.equal(lookup('2a19', 'characteristic').name, 'Battery Level');
  assert.equal(lookup('2901', 'descriptor').name, 'Characteristic User Description');
  const service = '53527aa4-29f7-ae11-4e74-997334782568';
  const write = 'ee684b1a-1e9b-ed3e-ee55-f894667e92ac';
  assert.equal(lookup(service, 'service').name, 'Baseus shared BLE control service');
  assert.equal(lookup(write, 'characteristic').name, 'Baseus BLE write characteristic');
  assert.equal(lookup(write, 'service'), undefined);
  assert.equal(lookup(custom, 'service'), undefined);
  assert.throws(() => uuid('bad'));
});

test('chooser separates OR filters from extra permissions and validates input', () => {
  assert.deepEqual(chooserOptions(), { acceptAllDevices: true, optionalServices: [] });
  assert.deepEqual(chooserOptions({ filter: '180f,180a', extra: `${custom} 180f` }), {
    filters: [{ services: [uuid('180f')] }, { services: [uuid('180a')] }], optionalServices: [custom, uuid('180f')],
  });
  assert.ok(chooserOptions({ standard: true }).optionalServices.includes(uuid('180f')));
  assert.throws(() => chooserOptions({ extra: 'not-a-uuid' }));
});

test('hex is exact, including DataView offsets', () => {
  const bytes = parseHex('01 fF 12');
  assert.equal(hex(new DataView(bytes.buffer, 1, 1)), 'ff');
  assert.throws(() => parseHex('12a'));
});

test('demo honors grants and supports GATT discovery and disconnect', async () => {
  const demo = createDemo();
  assert.deepEqual(await demo.getDevices(), []);
  await assert.rejects(demo.requestDevice(chooserOptions({ filter: '1809' })), { name: 'NotFoundError' });
  const collar = await demo.requestDevice(chooserOptions({ filter: '180a' }));
  assert.equal(collar.name, 'Gatto demo collar');
  await collar.forget();
  const device = await demo.requestDevice(chooserOptions({ filter: '180f' }));
  const states = [];
  const session = new DeviceSession(state => states.push(state));
  await session.connect(device);
  const tree = await session.inspect();
  assert.equal(tree.length, 1);
  const battery = tree[0].characteristics[0];
  assert.equal(hex(await battery.characteristic.readValue()), '57');
  assert.equal(battery.descriptors.length, 1);
  const received = [];
  await session.subscribe(battery.characteristic, event => received.push(event));
  device.gatt.disconnect();
  battery.characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
  assert.deepEqual(received, []);
  assert.deepEqual(states, ['idle', 'connecting', 'connected', 'disconnected']);
  assert.equal(session.server, null);
  await device.forget();
  assert.deepEqual(await demo.getDevices(), []);
});

test('demo scan reveals matching devices in delay order', async () => {
  const demo = createDemo();
  const found = [];
  await new Promise(resolve => demo.scan(device => found.push(device.name), resolve, chooserOptions()));
  assert.deepEqual(found, ['Gatto demo piano', 'Gatto demo collar']);
  const filtered = [];
  await new Promise(resolve => demo.scan(device => filtered.push(device.name), resolve, chooserOptions({ filter: '180d' })));
  assert.deepEqual(filtered, ['Gatto demo collar']);
});

test('a late connect cannot revive a cancelled session', async () => {
  const device = Object.assign(new EventTarget(), { id: 'late' });
  const pending = Promise.withResolvers();
  const gatt = { connected: false, connect: () => pending.promise, disconnect() { this.connected = false; } };
  device.gatt = gatt;
  const session = new DeviceSession(() => {});
  const finished = session.connect(device);
  session.disconnect();
  gatt.connected = true;
  pending.resolve(gatt);
  await finished;
  assert.equal(gatt.connected, false);
  assert.equal(session.state, 'disconnected');
});
