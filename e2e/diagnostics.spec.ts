import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { completeWizard } from './wizard-helper';

async function downloadReport(page: Page) {
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Activity' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download diagnostics' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^gatto-diagnostics-.*\.json$/);
  return readFile(await download.path(), 'utf8');
}

test('download diagnostics for two devices and separate chooser, GATT and payload results', async ({ page }) => {
  const serviceUuid = '0000180f-0000-1000-8000-00805f9b34fb';
  const characteristicUuid = '00002a19-0000-1000-8000-00805f9b34fb';
  await page.addInitScript(({ serviceUuid, characteristicUuid }) => {
    function device(letter: string) {
      const characteristic = {
        uuid: characteristicUuid,
        properties: { read: true },
        async getDescriptors() {
          if (letter === 'B') throw new DOMException('Descriptor access denied', 'SecurityError');
          return [];
        },
        async readValue() {
          if (letter === 'B') throw new DOMException('Read not permitted', 'NotSupportedError');
          return new DataView(Uint8Array.of(0xde, 0xad, 0xbe, 0xef).buffer);
        },
      };
      let attempts = 0;
      const target = new EventTarget();
      return Object.assign(target, {
        id: `private-browser-id-${letter}`,
        name: `Fixture ${letter}`,
        gatt: {
          connected: false,
          async connect() {
            if (++attempts > 1) throw new DOMException('Connection timed out', 'NetworkError');
            this.connected = true;
            return this;
          },
          disconnect() { this.connected = false; target.dispatchEvent(new Event('gattserverdisconnected')); },
          async getPrimaryServices() {
            return [{ uuid: serviceUuid, async getCharacteristics() { return [characteristic]; } }];
          },
        },
      });
    }
    const devices = [device('A'), device('B')];
    let selected = 0;
    Object.defineProperty(navigator, 'bluetooth', {
      value: {
        async getAvailability() { return true; },
        async getDevices() { return devices.slice(0, selected); },
        async requestDevice() {
          const result = devices[selected];
          if (!result) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
          selected++;
          return result;
        },
      },
    });
  }, { serviceUuid, characteristicUuid });
  await page.goto('#/devices');
  const navigation = page.getByRole('navigation', { name: 'Pages' });
  async function choose() {
    await navigation.getByRole('link', { name: 'Devices' }).click();
    await page.getByRole('button', { name: 'Scan for a device' }).click();
    await page.getByLabel('Service UUID filters').fill('180f');
    await page.getByLabel('Additional access').fill('180a');
    await page.getByRole('switch', { name: 'All standard SIG GATT services' }).uncheck();
    await page.getByRole('button', { name: 'Scan', exact: true }).click();
    await page.getByRole('button', { name: 'Open chooser' }).click();
  }
  for (const letter of ['A', 'B']) {
    await choose();
    await completeWizard(page);
    await expect(page.getByRole('heading', { name: `Fixture ${letter}` })).toBeVisible();
    await page.getByRole('button', { name: 'Battery', exact: true }).click();
    await page.getByRole('button', { name: /Battery Level/ }).click();
    await page.getByRole('button', { name: 'Read', exact: true }).click();
    if (letter === 'A') await expect(page.getByText('Read: de ad be ef')).toBeVisible();
    else await expect(page.getByRole('alert').filter({ hasText: 'Read not permitted' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Connection timed out' })).toBeVisible();
  await choose();
  await expect(page.getByRole('alert').filter({ hasText: 'cancelled the requestDevice() chooser' })).toBeVisible();

  const raw = await downloadReport(page);
  expect(raw).not.toContain('de ad be ef');
  expect(raw).not.toContain('private-browser-id-');
  const report = JSON.parse(raw);
  expect(report).toMatchObject({ schemaVersion: 1, build: expect.any(String), environment: { demo: false, webBluetoothPresent: true }, droppedEntries: 0 });
  const details = report.events.flatMap((event: { details?: unknown }) => event.details ? [event.details] : []);
  expect(details).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: 'Check Bluetooth availability', outcome: 'completed', available: true }),
    expect.objectContaining({ action: 'Browser chooser', outcome: 'started', attempt: expect.any(Number), request: {
      filters: [{ services: [serviceUuid] }], optionalServices: ['0000180a-0000-1000-8000-00805f9b34fb'],
    } }),
    expect.objectContaining({ action: 'Browser chooser', outcome: 'failed', errorName: 'NotFoundError' }),
    expect.objectContaining({ action: 'Connect GATT', outcome: 'completed', device: 'device-1', name: 'Fixture A' }),
    expect.objectContaining({ action: 'Connect GATT', outcome: 'completed', device: 'device-2', name: 'Fixture B' }),
    expect.objectContaining({ action: 'Connect GATT', outcome: 'failed', device: 'device-2', errorName: 'NetworkError' }),
    expect.objectContaining({ action: 'Discover GATT', outcome: 'completed', device: 'device-2', services: [{
      uuid: serviceUuid, error: null, characteristics: [{ uuid: characteristicUuid, properties: ['read'], descriptors: [], error: 'SecurityError: Descriptor access denied' }],
    }] }),
    expect.objectContaining({ action: 'Read', outcome: 'completed', device: 'device-1', serviceUuid, characteristicUuid, byteCount: 4 }),
    expect.objectContaining({ action: 'Read', outcome: 'failed', device: 'device-2', serviceUuid, characteristicUuid, errorName: 'NotSupportedError' }),
  ]));
});

test('can export browser diagnostics without an available Web Bluetooth API', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { value: undefined }));
  await page.goto('#/devices');
  await expect(page.getByText('Web Bluetooth is not available in this browser.')).toBeVisible();
  const report = JSON.parse(await downloadReport(page));
  expect(report.environment).toMatchObject({ demo: false, webBluetoothPresent: false, secureContext: true });
});
