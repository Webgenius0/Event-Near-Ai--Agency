import { expect, test } from '@playwright/test';
import { VIEWPORTS, designSnapshot } from './design-snapshot';

/** TASK-057 — Agency auth & access frames G-01 – G-05 (no dashboard shell). */
const EMAIL = 'olivia.hartman@hudsoncare.example';

test('Agency auth — G-01 – G-05', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);

  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await designSnapshot(page, 'G-01');

  await page.goto(`/forgot-password?email=${encodeURIComponent(EMAIL)}`);
  await expect(page.getByRole('button', { name: 'Send reset link' })).toBeVisible();
  await designSnapshot(page, 'G-02');

  await page.goto(`/reset-password?token=demo-reset-token&email=${encodeURIComponent(EMAIL)}`);
  await expect(page.getByLabel('New password')).toBeVisible();
  await designSnapshot(page, 'G-03');

  await page.getByLabel('New password').fill('NewVisits2026');
  await page.getByLabel('Confirm password').fill('NewVisits2026');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
  await designSnapshot(page, 'G-04');

  await page.goto('/access-restricted');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await designSnapshot(page, 'G-05');
});
