import { expect, test } from '@playwright/test';

test('choose, inspect, subscribe, write and revoke a simulated device', async ({ page }) => {
  await page.goto('?demo');
  await page.getByRole('button', { name: 'Choose simulated device' }).click();
  await expect(page.getByText('2 accessible primary service(s).', { exact: true }).first()).toBeVisible();
  await page.getByText(/^Battery Level · 00002a19/).click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByText('Read: 57', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Discover again' })).toBeDisabled();
  await expect(page.getByText(/^Update: 56$/)).toBeVisible();
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await page.getByText('a8a00002-27a3-4e0d-9225-6bb821b00100', { exact: true }).click();
  await page.getByLabel('Hex bytes to write').fill('01 ff');
  await page.getByRole('button', { name: 'Write with response', exact: true }).click();
  await expect(page.getByText('Write with response: 01 ff', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Watch selected device' }).click();
  await expect(page.locator('pre').filter({ hasText: '"rssi": -54' })).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect / cancel' }).click();
  await expect(page.getByRole('status')).toHaveText('Disconnected.');
  await page.getByRole('button', { name: 'Reconnect' }).click();
  await expect(page.getByRole('status')).toContainText('GATT connected.');
  await page.getByRole('button', { name: 'Revoke browser grant' }).click();
  await expect(page.getByText(/^0 browser-permitted device/)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('No active connection.');
});

test('production shell can reload offline', async ({ page, context }) => {
  await page.goto('?demo');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Device Manager');
  await page.getByRole('button', { name: 'Choose simulated device' }).click();
  await expect(page.getByRole('status')).toContainText('GATT connected.');
});
