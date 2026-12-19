import { expect, test } from '@playwright/test';

test('device access action stages known UUIDs for review without opening the chooser', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).chooserCalls = 0;
    Object.defineProperty(navigator, 'bluetooth', { value: {
      async getAvailability() { return true; },
      async getDevices() { return [{ id: 'a', name: 'Other device' }]; },
      async requestDevice() { (window as any).chooserCalls++; throw new Error('unexpected chooser'); },
    } });
  });
  await page.goto('#/devices');
  await page.getByRole('link', { name: /Other device/ }).click();
  await page.getByLabel('Service UUID', { exact: true }).fill('180f');
  await page.getByRole('button', { name: 'Add service' }).click();
  await page.getByRole('button', { name: 'Request access to known services' }).click();
  await expect(page.getByLabel('Additional access')).toHaveValue(/0000180f-0000-1000-8000-00805f9b34fb/);
  expect(await page.evaluate(() => (window as any).chooserCalls)).toBe(0);
});
