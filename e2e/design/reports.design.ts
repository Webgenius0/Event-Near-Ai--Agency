import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-054 — reports G-69 – G-74. */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-69 – G-74 reports tabs', async ({ page }) => {
  await logIn(page);

  // G-69 Reports — Bookings
  await page.getByRole('link', { name: 'Reports' }).first().click();
  await expect(page).toHaveURL(/\/agency\/reports/);
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Bookings report' })).toBeVisible();
  await designSnapshot(page, 'G-69');

  // G-70 Reports — Companions
  await page.getByRole('tab', { name: 'Companions' }).click();
  await expect(page.getByRole('table', { name: 'Companions report' })).toBeVisible();
  await designSnapshot(page, 'G-70');

  // G-71 Reports — Services
  await page.getByRole('tab', { name: 'Services' }).click();
  await expect(page.getByText('Bookings by service')).toBeVisible();
  await designSnapshot(page, 'G-71');

  // G-72 Reports — Family activity
  await page.getByRole('tab', { name: 'Families' }).click();
  await expect(page.getByText('New families per week')).toBeVisible();
  await designSnapshot(page, 'G-72');

  // G-73 Reports — Revenue summary (Payments)
  await page.getByRole('tab', { name: 'Payments' }).click();
  await expect(page.getByText('Recorded value per week')).toBeVisible();
  await designSnapshot(page, 'G-73');

  // G-74 Reports — Reviews / Cancellations
  await page.getByRole('tab', { name: 'Reviews' }).click();
  await expect(page.getByRole('table', { name: 'Reviews report' })).toBeVisible();
  await designSnapshot(page, 'G-74');
});
