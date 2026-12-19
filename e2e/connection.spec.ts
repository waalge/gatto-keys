import { expect, test } from '@playwright/test';
import { fixture, installBluetooth } from './bluetooth-fixture';

const battery = '0000180f-0000-1000-8000-00805f9b34fb';
const extra = 'a8a00001-27a3-4e0d-9225-6bb821b00100';

test.beforeEach(async ({ page }) => { await installBluetooth(page); });

test('one chooser click connects, cancellation stays put, and tab handles reconnect without getDevices', async ({ page }) => {
  await page.goto('#/devices');
  expect((await fixture(page)).chooser).toHaveLength(0);
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture A' })).toBeVisible();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
  const first = await fixture(page);
  expect(first.chooser).toHaveLength(1);
  expect(first.chooser[0]).toMatchObject({ acceptAllDevices: true, optionalServices: expect.arrayContaining([battery]) });
  expect(first.read).toBe(0);
  expect(first.write).toBe(0);
  expect(first.start).toBe(0);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('link', { name: 'Devices', exact: true }).first().click();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
  expect((await fixture(page)).chooser).toHaveLength(1);
  await page.getByRole('link', { name: 'Devices', exact: true }).first().click();
  await page.evaluate(() => { (window as any).bluetoothFixture.state.selected = 'b'; });
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture B' })).toBeVisible();
  await page.getByRole('link', { name: 'Devices', exact: true }).first().click();
  await expect(page.getByText('Fixture A')).toBeVisible();
  await expect(page.getByText('Fixture B')).toBeVisible();
  await page.evaluate(() => { (window as any).bluetoothFixture.state.cancel = true; });
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page).toHaveURL(/#\/devices$/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('advanced chooser filter and additional access do not leak to the next default request', async ({ page }) => {
  await page.goto('#/devices');
  await page.getByRole('button', { name: 'Advanced' }).click();
  await page.getByLabel('Advertised service UUIDs').fill('180f');
  await page.getByLabel('Additional service UUIDs').fill(extra);
  await page.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fixture A' })).toBeVisible();
  const options = (await fixture(page)).chooser[0];
  expect(options.filters).toEqual([{ services: [battery] }]);
  expect(options.optionalServices).toContain(extra);
  await page.getByRole('link', { name: 'Devices', exact: true }).first().click();
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect.poll(async () => (await fixture(page)).chooser.length).toBe(2);
  const next = (await fixture(page)).chooser[1];
  expect(next.acceptAllDevices).toBe(true);
  expect(next.filters).toBeUndefined();
  expect(next.optionalServices).not.toContain(extra);
});

test('connection failure can be retried using the selected handle', async ({ page }) => {
  await page.goto('#/devices');
  await page.evaluate(() => { (window as any).bluetoothFixture.state.failConnect = true; });
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByText(/Connection failed/)).toBeVisible();
  await page.evaluate(() => { (window as any).bluetoothFixture.state.failConnect = false; });
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
  expect((await fixture(page)).chooser).toHaveLength(1);
});

test('connected empty inventory does not claim the device has no services', async ({ page }) => {
  await page.goto('#/devices');
  await page.evaluate(() => { (window as any).bluetoothFixture.state.empty = true; });
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByText('Connected. No accessible services found.')).toBeVisible();
  await expect(page.getByText(/inventory may be incomplete/)).toBeVisible();
});
