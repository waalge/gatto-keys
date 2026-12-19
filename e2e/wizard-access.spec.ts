import { expect, test } from '@playwright/test';

test('service search and access request return to the selected device', async ({ page }) => {
  await page.goto('?demo#/scan');
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await page.getByRole('link', { name: /Gatto demo piano/ }).click();
  await page.getByLabel('Search services').fill('battery');
  await page.getByRole('button', { name: 'Add Battery', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Shortlist' })).toBeVisible();
  await page.getByRole('button', { name: 'Request', exact: true }).click();
  await expect(page.getByText(/Requesting services for/)).toContainText('Gatto demo piano');
  await expect(page.getByLabel('Additional access')).toHaveValue(/0000180f-0000-1000-8000-00805f9b34fb/);
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await page.getByRole('link', { name: /Gatto demo piano/ }).click();
  await expect(page.getByRole('heading', { name: 'Connect and probe' })).toBeVisible();
  await expect(page.getByText(/Device selected again/)).toBeVisible();
});
