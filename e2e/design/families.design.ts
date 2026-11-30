import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-048 — families G-21 – G-25 (Hudson Care Companions, family Grace Chen) and G-26 (Harlem Hearth, none yet). */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-21 – G-25 families list and family details', async ({ page }) => {
  await logIn(page);
  await page.getByRole('link', { name: 'Families' }).first().click();
  await expect(page.getByRole('link', { name: /^View / }).first()).toBeVisible();
  await designSnapshot(page, 'G-21');

  await page.getByRole('link', { name: 'View Grace Chen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Grace Chen' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recipients booked with you' })).toBeVisible();
  await designSnapshot(page, 'G-22');

  await page.getByRole('tab', { name: 'Recipients' }).click();
  const wei = page.getByRole('button', { name: /Wei Chen/ });
  if (await wei.isVisible()) await wei.click();
  await expect(page.getByRole('heading', { name: 'Visit address' })).toBeVisible();
  await designSnapshot(page, 'G-23');

  await page.getByRole('tab', { name: 'Booking history' }).click();
  await expect(page.getByText(/^#EN-\d{4}$/).first()).toBeVisible();
  await designSnapshot(page, 'G-24');

  await page.getByRole('tab', { name: 'Communication' }).click();
  await expect(page.getByText(/^#EN-\d{4}/).first()).toBeVisible();
  await designSnapshot(page, 'G-25');
});

test('G-26 families — empty (new agency)', async ({ page }) => {
  await logIn(page, 'denise.carter@harlemhearth.example');
  await page.getByRole('link', { name: 'Families' }).first().click();
  await expect(page.getByText('No families yet')).toBeVisible();
  await designSnapshot(page, 'G-26');
});
