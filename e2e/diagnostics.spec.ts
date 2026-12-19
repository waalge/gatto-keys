import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { installBluetooth } from './bluetooth-fixture';

async function downloadReport(page: Page) {
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Activity' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download diagnostics' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^gatto-diagnostics-.*\.json$/);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

test('diagnostics record chooser, connect, discovery and explicit read without payload', async ({ page }) => {
  await installBluetooth(page);
  await page.goto('#/devices');
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('pre')).toHaveText('2a');
  const report = await downloadReport(page);
  expect(report).toMatchObject({ schemaVersion: 1, environment: { demo: false, webBluetoothPresent: true }, droppedEntries: 0 });
  const details = report.events.flatMap((event: { details?: unknown }) => event.details ? [event.details] : []);
  expect(details).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: 'Browser chooser', outcome: 'started' }),
    expect.objectContaining({ action: 'Connect GATT', outcome: 'completed', device: 'device-1' }),
    expect.objectContaining({ action: 'Discover GATT', outcome: 'completed', device: 'device-1' }),
    expect.objectContaining({ action: 'Read', outcome: 'completed', device: 'device-1', byteCount: 1 }),
  ]));
  expect(JSON.stringify(report)).not.toContain('"payload"');
});

test('can export diagnostics without an available Web Bluetooth API', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { value: undefined }));
  await page.goto('#/devices');
  await expect(page.getByText(/Bluetooth is unavailable/)).toBeVisible();
  const report = await downloadReport(page);
  expect(report.environment).toMatchObject({ demo: false, webBluetoothPresent: false, secureContext: true });
});
