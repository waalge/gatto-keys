import { expect, test, type Page } from '@playwright/test';

async function choosePiano(page: Page) {
  await page.getByRole('button', { name: 'Choose a device' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose demo device' });
  await expect(picker.getByRole('button', { name: 'Gatto demo collar' })).toBeVisible();
  await picker.getByRole('button', { name: 'Gatto demo piano' }).click();
  await expect(page.getByRole('heading', { name: 'Gatto demo piano' })).toBeVisible();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
}

test('demo picker supports cancel, connect and explicit additional access', async ({ page }) => {
  await page.goto('?demo#/devices');
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/#\/devices$/);
  await choosePiano(page);
  await page.getByRole('link', { name: 'Read', exact: true }).first().click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('pre')).toHaveText('57');
  await page.getByRole('link', { name: 'Device', exact: true }).first().click();
  await page.getByText('Access', { exact: true }).click();
  await page.getByLabel('Additional service UUIDs').fill('a8a00001-27a3-4e0d-9225-6bb821b00100');
  await page.getByRole('button', { name: 'Request', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Gatto demo piano' }).click();
  await expect(page.getByRole('strong').filter({ hasText: 'a8a00002-27a3-4e0d-9225-6bb821b00100' })).toBeVisible();
});

test('production shell can reload offline', async ({ page, context }) => {
  await page.goto('?demo');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Devices');
  await choosePiano(page);
});
