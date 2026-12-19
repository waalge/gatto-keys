import { expect, test } from '@playwright/test';

test('top-level headings have consistent positions and repeat the navigation icon', async ({ page }) => {
  await page.goto('?demo#/devices');
  let first: { x: number; y: number; height: number } | null = null;
  for (const [label, icon] of [['Devices', 'device'], ['Registry', 'registry'], ['Activity', 'activity'], ['Settings', 'settings']]) {
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: label }).click();
    const heading = page.getByRole('heading', { name: label, exact: true });
    await expect(heading).toBeVisible();
    const headingIcon = heading.locator('..').locator('.page-icon use');
    const navIcon = page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: label }).locator('use');
    await expect(headingIcon).toHaveAttribute('href', `./tab-icons.svg#${icon}`);
    await expect(navIcon).toHaveAttribute('href', `./tab-icons.svg#${icon}`);
    const iconUrl = new URL((await headingIcon.getAttribute('href'))!, page.url());
    expect(iconUrl.pathname).toBe('/gatto/tab-icons.svg');
    const response = await page.request.get(iconUrl.href);
    expect(response.ok()).toBeTruthy();
    expect(await response.text()).toContain(`<symbol id="${icon}"`);
    const box = await heading.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('Missing heading box');
    if (first) {
      expect(box.x).toBeCloseTo(first.x, 1);
      expect(box.y).toBeCloseTo(first.y, 1);
      expect(box.height).toBeCloseTo(first.height, 1);
    } else first = box;
  }
});

test('settings ends with the build revision', async ({ page }) => {
  await page.goto('?demo#/settings');
  const settings = page.getByLabel('Settings', { exact: true });
  await expect(settings.locator(':scope > p:last-child')).toContainText('Git version:');
  await expect(settings.locator(':scope > p:last-child code')).not.toBeEmpty();
});

test('settings groups controls and reveals contextual help on demand', async ({ page }) => {
  await page.goto('?demo#/settings');
  for (const name of ['Connection', 'Demo', 'Maintenance']) {
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  const help = page.getByLabel('Help: Saved app data');
  const explanation = page.getByText('Remove saved app preferences and reload, clearing activity.', { exact: false });
  await expect(explanation).toBeHidden();
  await help.click();
  await expect(explanation).toBeVisible();
  await help.click();
  await expect(explanation).toBeHidden();
});

test('settings can refresh and remove saved app data without touching other data', async ({ page }) => {
  await page.goto('#/settings');
  await page.evaluate(() => {
    localStorage.setItem('gatto.device-manager.selected.names', '{"id":"name"}');
    localStorage.setItem('unrelated', 'keep');
  });
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Remove all data' }).click();
  expect(await page.evaluate(() => localStorage.getItem('gatto.device-manager.selected.names'))).not.toBeNull();
  page.once('dialog', dialog => dialog.accept());
  await Promise.all([page.waitForLoadState('load'), page.getByRole('button', { name: 'Remove all data' }).click()]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('gatto.device-manager.selected.names'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('unrelated'))).toBe('keep');
  await page.getByRole('button', { name: 'Force refresh' }).click();
  await expect(page).toHaveURL(/_refresh=\d+/);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});

test('hash routes are shareable and scanner results remain transient', async ({ page }) => {
  await page.goto('?demo#/scan');
  await expect(page.getByRole('heading', { name: 'Scan settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Scan', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Scan settings' })).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Pages' });
  await navigation.getByRole('link', { name: 'Registry', exact: true }).click();
  await expect(page).toHaveURL(/#\/registry$/);
  await page.goto('?demo#/registry/2a37');
  await expect(page.getByRole('heading', { name: 'Heart Rate Measurement' })).toBeVisible();
  await expect(page.getByText('Heart Rate Value Format:', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open original GATT Specification Supplement entry in a new tab' })).toHaveAttribute('target', '_blank');
  await navigation.getByRole('link', { name: 'Registry', exact: true }).click();
  await expect(page).toHaveURL(/#\/registry$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Heart Rate Measurement' })).toBeVisible();
  await page.goto('?demo#/registry/180f');
  await expect(page.getByText('No definition is available in the current registry snapshot.')).toBeVisible();
  await page.goto('?demo#/registry/2a19');
  await expect(page.getByText(/Allowed range is 0 to 100/)).toBeVisible();
  await page.goto('?demo#/registry/not-a-uuid');
  await expect(page.getByText('No assigned-numbers entry for not-a-uuid.')).toBeVisible();
  await page.goto('?demo#/device/test%2Fdevice');
  await expect(page.getByLabel('Device', { exact: true })).toBeVisible();
  await page.goto('?demo#/unknown');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
