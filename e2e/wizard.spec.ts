import { expect, test } from '@playwright/test';

test('selected device is probed in a rerunnable wizard', async ({ page }) => {
  await page.goto('?demo#/scan');
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await page.getByRole('link', { name: /Gatto demo piano/ }).click();
  await expect(page).toHaveURL(/#\/wizard\//);
  await expect(page.getByRole('heading', { name: 'Identify and prepare' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Device status: No link' })).toBeVisible();
  await page.getByLabel('Known service UUID').fill('180f');
  await page.getByRole('button', { name: 'Remember service', exact: true }).last().click();
  await expect(page.getByText(/Remembering a UUID does not grant access/)).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Connect and discover' }).click();
  await expect(page.getByText('Connection: connected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Battery', exact: true })).toBeVisible();
  await expect(page.getByText(/Properties:.*read/).first()).toBeVisible();
  await expect(page.getByText(/not necessarily the complete device service list/)).toBeVisible();
  await page.getByRole('link', { name: 'Open device page' }).click();
  await page.getByRole('link', { name: 'Run connection wizard' }).click();
  await expect(page.getByRole('heading', { name: 'Identify and prepare' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Remove 0000180f/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Discover again' })).toBeVisible();
});
