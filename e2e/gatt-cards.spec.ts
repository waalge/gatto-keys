import { expect, test, type Page } from '@playwright/test';
import { fixture, installBluetooth } from './bluetooth-fixture';

async function openDevice(page: Page) {
  await installBluetooth(page);
  await page.goto('#/devices');
  await page.getByRole('button', { name: 'Choose a device' }).click();
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
}

test('inventory is visible without expansion and action links never perform value I/O', async ({ page }) => {
  await openDevice(page);
  await expect(page.getByRole('heading', { name: /Battery/ })).toBeVisible();
  for (const action of ['Read', 'Write', 'Watch']) {
    await page.getByRole('link', { name: action, exact: true }).click();
    await expect(page.getByRole('heading', { name: action, exact: true })).toBeVisible();
    const calls = await fixture(page);
    expect([calls.read, calls.write, calls.start]).toEqual([0, 0, 0]);
    await page.getByRole('link', { name: 'Device', exact: true }).first().click();
  }
  await page.getByRole('link', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('pre')).toHaveText('2a');
  await page.getByRole('link', { name: 'Device', exact: true }).first().click();
  await page.getByRole('link', { name: 'Write', exact: true }).click();
  await page.getByLabel('Value').fill('01 ff');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/does not confirm/)).toBeVisible();
  expect((await fixture(page)).write).toBe(1);
});

test('leaving during pending Watch start eventually stops the subscription', async ({ page }) => {
  await openDevice(page);
  await page.evaluate(() => { (window as any).bluetoothFixture.state.holdStart = true; });
  await page.getByRole('link', { name: 'Watch', exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect.poll(async () => (await fixture(page)).start).toBe(1);
  await page.getByRole('link', { name: 'Device', exact: true }).first().click();
  await page.evaluate(() => (window as any).bluetoothFixture.finishStart());
  await expect.poll(async () => (await fixture(page)).stop).toBe(1);
});

test('a saved action URL becomes stale on rediscovery', async ({ page }) => {
  await openDevice(page);
  await page.getByRole('link', { name: 'Read', exact: true }).click();
  const actionUrl = page.url();
  await page.getByRole('link', { name: 'Device', exact: true }).first().click();
  await page.getByText('More', { exact: true }).click();
  await page.getByRole('button', { name: 'Discover services' }).click();
  await expect.poll(async () => (await fixture(page)).discover).toBe(2);
  await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
  await page.evaluate(url => { location.hash = new URL(url).hash; }, actionUrl);
  await expect(page.getByRole('status').filter({ hasText: /stale or disconnected/ })).toBeVisible();
  expect((await fixture(page)).read).toBe(0);
});

test('a delayed read cannot populate a replacement action', async ({ page }) => {
  await openDevice(page);
  await page.evaluate(() => { (window as any).bluetoothFixture.state.holdRead = true; });
  await page.getByRole('link', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect.poll(async () => (await fixture(page)).read).toBe(1);
  await page.getByRole('link', { name: 'Device', exact: true }).first().click();
  await page.getByRole('link', { name: 'Read', exact: true }).click();
  await page.evaluate(() => (window as any).bluetoothFixture.finishRead());
  await expect(page.locator('pre')).toHaveCount(0);
});
