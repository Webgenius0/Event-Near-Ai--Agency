import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-046 — G-06 overview (Hudson, active agency) and G-07 new agency (Harlem Hearth, nothing set up yet). */
async function logIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
}

test('G-06 overview', async ({ page }) => {
  await logIn(page, 'olivia.hartman@hudsoncare.example');
  await expect(page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Olivia$/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Bookings per week, last 7 weeks' })).toBeVisible();
  await designSnapshot(page, 'G-06');
});

test('G-07 overview — new agency', async ({ page }) => {
  await logIn(page, 'denise.carter@harlemhearth.example');
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible();
  await designSnapshot(page, 'G-07');
});
