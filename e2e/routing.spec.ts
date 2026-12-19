import { expect, test } from '@playwright/test';

test('top-level headings have consistent positions and repeat the navigation icon', async ({ page }) => {
  await page.goto('?demo#/devices');
  let first: { x: number; y: number; height: number } | null = null;
  for (const [label, icon] of [['Devices', 'device'], ['Registry', 'registry'], ['Activity', 'activity'], ['Settings', 'settings']]) {
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: label }).click();
    const heading = page.getByRole('heading', { name: label, exact: true });
    await expect(heading).toBeVisible();
    const headingIcon = heading.locator('xpath=ancestor::header').locator('.page-icon use');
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

test('label and action rows align at both edges on narrow and wide screens', async ({ page }) => {
  for (const width of [320, 900]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('?demo#/settings');
    const rows = page.locator('.settings-action');
    for (const row of await rows.all()) {
      const bounds = await row.boundingBox();
      const label = await row.locator('.row-label').boundingBox();
      const button = await row.getByRole('button').boundingBox();
      expect(bounds && label && button).toBeTruthy();
      expect(label!.x).toBeCloseTo(bounds!.x, 1);
      expect(button!.x + button!.width).toBeCloseTo(bounds!.x + bounds!.width, 1);
      expect(label!.x + label!.width).toBeLessThanOrEqual(button!.x);
    }
    await page.goto('?demo#/devices');
    await page.getByRole('button', { name: 'Choose a device' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Gatto demo piano' }).click();
    await expect(page.getByText('Battery Level', { exact: true })).toBeVisible();
    const row = page.locator('.inventory-row').filter({ hasText: 'Battery Level' });
    const rowBounds = await row.locator('.split-row').boundingBox();
    const actions = await row.locator('.inventory-actions').boundingBox();
    expect(actions!.x + actions!.width).toBeCloseTo(rowBounds!.x + rowBounds!.width, 1);
    await page.getByRole('link', { name: 'Devices', exact: true }).last().click();
    const device = page.locator('.device-list li').first();
    await expect(device).toBeVisible();
    await expect(device.getByRole('button')).toBeVisible();
    const deviceBounds = await device.boundingBox();
    const action = await device.getByRole('button').boundingBox();
    expect(deviceBounds).not.toBeNull();
    expect(action).not.toBeNull();
    const inset = await device.evaluate(el => {
      const style = getComputedStyle(el);
      return parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth);
    });
    expect(action!.x + action!.width).toBeCloseTo(deviceBounds!.x + deviceBounds!.width - inset, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('hash routes are shareable and legacy scan links return to Devices', async ({ page }) => {
  await page.goto('?demo#/scan');
  await expect(page.getByRole('heading', { name: 'Devices', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/devices$/);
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
