import assert from 'node:assert/strict';
import test from 'node:test';
import { chooserOptions, findWriter } from '../web/gatto-keys/bluetooth.mjs';
import { defaults } from '../web/gatto-keys/profile.mjs';

test('filters by service unless explicitly asking to see all devices', () => {
  const { service } = defaults;
  assert.deepEqual(chooserOptions(service, false), { filters: [{ services: [service] }] });
  assert.deepEqual(chooserOptions(service, true), { acceptAllDevices: true, optionalServices: [service] });
});

function fakeServer(characteristic) {
  return {
    async getPrimaryService(uuid) {
      assert.equal(uuid, defaults.service);
      return {
        async getCharacteristic(uuid) {
          assert.equal(uuid, defaults.characteristic);
          if (!characteristic) throw new DOMException('Missing', 'NotFoundError');
          return characteristic;
        },
      };
    },
  };
}

test('finds the configured characteristic and uses only write with response', async () => {
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(bytes) {
      assert.equal(this, characteristic);
      assert.deepEqual(bytes, Uint8Array.of(13, 10));
    },
  };
  const write = await findWriter(fakeServer(characteristic), defaults);
  await write(Uint8Array.of(13, 10));
});

test('rejects missing services or characteristics and write-without-response-only devices', async () => {
  const missing = { getPrimaryService: async () => { throw new DOMException('Missing', 'NotFoundError'); } };
  await assert.rejects(findWriter(missing, defaults), /service not found/);
  await assert.rejects(findWriter(fakeServer(null), defaults), /characteristic not found/);
  await assert.rejects(findWriter(fakeServer({ properties: { writeWithoutResponse: true } }), defaults), /write with response/);
});
