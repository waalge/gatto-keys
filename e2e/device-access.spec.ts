import { expect, test } from '@playwright/test';
import { fixture, installBluetooth } from './bluetooth-fixture';

test('access requests stay on the original device and distinguish same and wrong selections', async ({ page }) => {
  await installBluetooth(page);
  await page.goto('#/devices');
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
  await page.getByText('Access', { exact: true }).click();
  await page.getByLabel('Additional service UUIDs').fill('180a');
  await page.evaluate(() => { (window as any).bluetoothFixture.state.cancel = true; });
  await page.getByRole('button', { name: 'Request', exact: true }).click();
  await expect(page.getByLabel('Additional service UUIDs')).toHaveValue('180a');
  await expect(page).toHaveURL(/#\/device\/a$/);
  await page.evaluate(() => { const s = (window as any).bluetoothFixture.state; s.cancel = false; s.selected = 'b'; });
  await page.getByRole('button', { name: 'Request', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'different device' })).toBeVisible();
  await expect(page).toHaveURL(/#\/device\/a$/);
  expect((await fixture(page)).connect).toEqual(['a']);
  await page.evaluate(() => { (window as any).bluetoothFixture.state.selected = 'a'; });
  await page.getByRole('button', { name: 'Request', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Access requested' })).toBeVisible();
  const request = (await fixture(page)).chooser.at(-1);
  expect(request.acceptAllDevices).toBe(true);
  expect(request.filters).toBeUndefined();
  expect(request.optionalServices).toContain('0000180a-0000-1000-8000-00805f9b34fb');
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
});
