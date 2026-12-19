import { expect, test } from '@playwright/test';

test('demo byte session exercises ordering, receive, failures and fresh reconnect', async ({ page }) => {
  await page.goto('?demo#/devices');
  await page.getByText('Try the demo byte session').click();
  const lab = page.getByRole('region', { name: 'Demo byte session' });
  const activity = lab.getByRole('list', { name: 'Demo session activity' });
  const send = lab.getByLabel('Bytes to send (hex)');
  await expect(lab.getByText('Session demo-1: ready')).toBeVisible();
  await send.fill('0');
  await lab.getByRole('button', { name: 'Send bytes' }).click();
  await expect(lab.getByRole('alert')).toHaveText(/complete hex bytes/);
  await expect(activity.getByText(/send/)).toHaveCount(0);
  await send.fill('01 ff');
  await lab.getByRole('button', { name: 'Send bytes' }).click();
  await send.fill('02');
  await lab.getByRole('button', { name: 'Send bytes' }).click();
  await expect(activity.getByText('demo-1 send 01 ff: pending')).toBeVisible();
  await expect(activity.getByText('demo-1 send 02: pending')).toBeVisible();
  await lab.getByRole('button', { name: 'Complete simulated write' }).click();
  await expect(activity.getByText('demo-1 send 01 ff: sent')).toBeVisible();
  await expect(lab.getByRole('button', { name: 'Fail simulated write' })).toBeEnabled();
  await lab.getByRole('button', { name: 'Fail simulated write' }).click();
  await expect(activity.getByText('demo-1 send 02: unknown (sink-failed)')).toBeVisible();
  await lab.getByLabel('Simulated incoming bytes (hex)').fill('1b 5b');
  await lab.getByRole('button', { name: 'Simulate receive' }).click();
  await expect(activity.getByText('demo-1 received: 1b 5b')).toBeVisible();
  await send.fill('03');
  await lab.getByRole('button', { name: 'Send bytes' }).click();
  await expect(lab.getByRole('button', { name: 'Complete simulated write' })).toBeEnabled();
  await send.fill('04');
  await lab.getByRole('button', { name: 'Send bytes' }).click();
  await lab.getByRole('button', { name: 'Disconnect demo session' }).click();
  await expect(activity.getByText('demo-1 send 03: unknown (closed)')).toBeVisible();
  await expect(activity.getByText('demo-1 send 04: not-sent (closed)')).toBeVisible();
  await expect(send).toHaveValue('04');
  await lab.getByRole('button', { name: 'Start new demo session' }).click();
  await expect(lab.getByText('Session demo-2: ready')).toBeVisible();
  await expect(lab.getByRole('button', { name: 'Complete simulated write' })).toBeDisabled();
  await expect(activity.getByText(/demo-2 send/)).toHaveCount(0);
});

test('the session lab is not offered outside demo mode', async ({ page }) => {
  await page.goto('#/devices');
  await expect(page.getByText('Try the demo byte session')).toHaveCount(0);
});
