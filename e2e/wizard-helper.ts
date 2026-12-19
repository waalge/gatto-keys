import { expect, type Page } from '@playwright/test';

export async function completeWizard(page: Page) {
  await expect(page.getByRole('heading', { name: 'Device connection wizard' })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Connect and discover' }).click();
  await expect(page.getByText('Connection: connected', { exact: true })).toBeVisible();
  await expect(page.getByText('discovering…')).not.toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('link', { name: 'Open device page' }).click();
}
