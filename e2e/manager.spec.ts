import { expect, test, type Page } from '@playwright/test';
import { completeWizard } from './wizard-helper';

async function choosePiano(page: Page) {
  await page.getByRole('button', { name: 'Scan for a device' }).click();
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await page.getByRole('link', { name: /Gatto demo piano/ }).click();
  await completeWizard(page);
  await expect(page.getByRole('heading', { name: 'Gatto demo piano' })).toBeVisible();
}

test('choose, inspect, subscribe, write and revoke a simulated device', async ({ page }) => {
  await page.goto('?demo');
  await choosePiano(page);
  await page.getByRole('button', { name: 'Battery', exact: true }).click();
  await page.getByRole('button', { name: /Battery Level/ }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByText('Read: 57', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Subscribe to Notify' }).click();
  await expect(page.getByRole('button', { name: 'Discover services' })).toBeDisabled();
  await expect(page.getByText('Update: 56', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unsubscribe from Notify' }).click();
  await page.getByRole('button', { name: /Unknown.*a8a00001/ }).click();
  await page.getByRole('button', { name: /a8a00002/ }).click();
  await page.getByLabel('Hex bytes for Write with response', { exact: true }).fill('01 ff');
  await page.getByRole('button', { name: 'Write with response', exact: true }).click();
  await expect(page.getByText('Write with response: 01 ff', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Watch advertisements' }).click();
  await expect(page.getByRole('region', { name: 'Actions' }).locator('pre').filter({ hasText: '"rssi": -54' })).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Device status: No link' })).toBeVisible();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Device status: Linked' })).toBeVisible();
  await page.getByRole('button', { name: 'Forget device' }).click();
  await expect(page.getByText('Forgot Gatto demo piano.', { exact: true })).toBeVisible();
});

test('production shell can reload offline', async ({ page, context }) => {
  await page.goto('?demo');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Devices');
  await choosePiano(page);
  await expect(page.getByRole('status', { name: 'Device status: Linked' })).toBeVisible();
});
