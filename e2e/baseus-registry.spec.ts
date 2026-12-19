import { expect, test } from '@playwright/test';

test('registry name hint requires explicit addition and does not open chooser', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).chooserCalls = 0;
    Object.defineProperty(navigator, 'bluetooth', { value: {
      async getAvailability() { return true; },
      async getDevices() { return [{ id: 'baseus', name: 'Bass BP1 Pro' }]; },
      async requestDevice() { (window as any).chooserCalls++; throw new Error('unexpected chooser'); },
    } });
  });
  await page.goto('#/devices');
  await page.getByRole('link', { name: /Bass BP1 Pro/ }).click();
  await expect(page.getByText('No known service UUIDs.')).toBeVisible();
  await expect(page.getByText('Name matches and discovered service UUID matches', { exact: false })).toBeVisible();
  await expect(page.getByText('Evidence: browser-reported name matches a registry alias.')).toBeVisible();
  await expect(page.getByRole('link', { name: /baseus-desktop/ })).toHaveAttribute('href', /afa90bd436273d9e75af175b10a7871f35b1fb62/);
  await page.getByRole('button', { name: 'Add to known services' }).click();
  await expect(page.getByText('No known service UUIDs.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Request access to known services' }).click();
  await expect(page.getByLabel('Additional access')).toHaveValue(/53527aa4-29f7-ae11-4e74-997334782568/);
  expect(await page.evaluate(() => (window as any).chooserCalls)).toBe(0);
});

for (const name of ['Unrelated name', 'Bass BP1 Pro']) {
  test(`discovered UUID suggests models for ${name} without duplication`, async ({ page }) => {
    await page.addInitScript((name) => {
      const target = new EventTarget();
      const device = Object.assign(target, {
        id: 'fixture', name,
        gatt: {
          connected: false,
          async connect() { this.connected = true; return this; },
          disconnect() { this.connected = false; target.dispatchEvent(new Event('gattserverdisconnected')); },
          async getPrimaryServices() {
            return [{ uuid: '53527aa4-29f7-ae11-4e74-997334782568', async getCharacteristics() { return []; } }];
          },
        },
      });
      Object.defineProperty(navigator, 'bluetooth', { value: {
        async getAvailability() { return true; },
        async getDevices() { return [device]; },
        async requestDevice() { throw new Error('unexpected chooser'); },
      } });
    }, name);
    await page.goto('#/devices');
    await page.getByRole('link', { name }).click();
    if (name === 'Unrelated name') await expect(page.getByRole('heading', { name: 'Possible registry matches' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    const matches = page.locator('[aria-labelledby="suggestions-heading"]');
    const model = matches.locator('section').filter({ has: page.getByRole('heading', { name: 'Baseus Bass BP1 Pro ANC', exact: true }) });
    await expect(model).toHaveCount(1);
    await expect(model.getByText('Evidence: discovered service UUID', { exact: false })).toContainText('53527aa4-29f7-ae11-4e74-997334782568');
    await expect(matches.getByText('not proof of device identity, compatibility', { exact: false })).toBeVisible();
    await expect(model.getByText('Evidence: browser-reported name matches a registry alias.')).toHaveCount(name === 'Bass BP1 Pro' ? 1 : 0);
    await expect(page.getByText('No known service UUIDs.')).toBeVisible();
    await model.getByRole('button', { name: 'Add to known services' }).click();
    await expect(model.getByRole('button', { name: 'Add to known services' })).toBeDisabled();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(model.getByText('Evidence: discovered service UUID', { exact: false })).toHaveCount(0);
  });
}
