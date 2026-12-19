import { expect, test } from '@playwright/test';

test('manage device associations and explicitly reuse them as optional access', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'bluetooth', { value: {
      async getAvailability() { return true; },
      async getDevices() { return [{ id: 'a', name: 'Device A' }, { id: 'b', name: 'Device B' }]; },
    } });
  });
  const battery = '0000180f-0000-1000-8000-00805f9b34fb';
  await page.goto('#/devices');
  await page.getByRole('link', { name: /Device A/ }).click();
  await page.getByLabel('Service UUID', { exact: true }).fill('invalid');
  await page.getByRole('button', { name: 'Add service' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid UUID');
  await page.getByLabel('Service UUID', { exact: true }).fill('180f');
  await page.getByRole('button', { name: 'Add service' }).click();
  await expect(page.getByText(battery, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(battery, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Devices', exact: true }).first().click();
  await page.getByRole('link', { name: /Device B/ }).click();
  await expect(page.getByText('No known service UUIDs.')).toBeVisible();
  await page.getByRole('link', { name: 'Devices', exact: true }).first().click();
  await page.getByRole('button', { name: 'Scan for a device' }).click();
  await page.getByRole('switch', { name: 'All standard SIG GATT services' }).uncheck();
  await page.getByLabel('Additional access').fill('180a');
  await page.getByLabel('Reuse known services for device').selectOption('a');
  await page.getByRole('button', { name: 'Add known services to additional access' }).click();
  await expect(page.getByLabel('Additional access')).toHaveValue(`180a, ${battery}`);
  await page.getByText('Chooser request').click();
  await expect(page.locator('pre')).toContainText(battery);
  await page.getByRole('button', { name: 'Devices', exact: true }).click();
  await page.getByRole('link', { name: /Device A/ }).click();
  await page.getByRole('button', { name: `Remove ${battery}` }).click();
  await expect(page.getByText('No known service UUIDs.')).toBeVisible();
});
