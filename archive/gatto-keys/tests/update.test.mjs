import assert from 'node:assert/strict';
import test from 'node:test';
import { checkForUpdate } from '../web/gatto-keys/update.mjs';

test('uses an already downloaded update without requiring the network', async () => {
  assert.equal(await checkForUpdate({
    waiting: {},
    update: () => assert.fail('The update is already downloaded'),
  }), true);
});

test('checks for a new version and reports when none is found', async () => {
  let checks = 0;
  assert.equal(await checkForUpdate({ active: {}, update: async () => { checks++; } }), false);
  assert.equal(checks, 1);
});

for (const [active, state, available] of [
  [{}, 'installed', true],
  [null, 'activated', false],
  [{}, 'redundant', false],
]) {
  test(`handles an installation ending as ${state}`, async () => {
    const worker = Object.assign(new EventTarget(), { state: 'installing' });
    const registration = {
      active,
      async update() { this.installing = worker; },
    };
    const checking = checkForUpdate(registration);
    await Promise.resolve();
    worker.state = state;
    worker.dispatchEvent(new Event('statechange'));
    if (state === 'redundant') await assert.rejects(checking, /installation failed/);
    else assert.equal(await checking, available);
  });
}

test('propagates a failed update check', async () => {
  await assert.rejects(checkForUpdate({
    async update() { throw new Error('Offline'); },
  }), /Offline/);
});
