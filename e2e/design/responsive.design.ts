import { expect, test } from '@playwright/test';
import { VIEWPORTS, designSnapshot } from './design-snapshot';

/** TASK-056 — tablet (1024 px) G-89 – G-91 and mobile web (390 px) G-92. */
test('G-89 – G-92 tablet and mobile web', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.tablet);
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();

  // G-89 Tablet — Overview
  await designSnapshot(page, 'G-89', { viewport: VIEWPORTS.tablet });

  // G-90 Tablet — Bookings
  await page.goto('/agency/bookings');
  await expect(page.getByRole('heading', { level: 1, name: 'Bookings' })).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
  await designSnapshot(page, 'G-90', { viewport: VIEWPORTS.tablet });

  // G-91 Tablet — Booking detail (assigned)
  await page.goto('/agency/bookings/1006');
  await expect(page.getByRole('heading', { level: 1, name: /Booking EN-1006/ })).toBeVisible();
  await designSnapshot(page, 'G-91', { viewport: VIEWPORTS.tablet });

  // G-92 Mobile web — Navigation drawer
  await page.goto('/agency');
  await page.setViewportSize(VIEWPORTS.mobile);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Main navigation' })).toBeVisible();
  await designSnapshot(page, 'G-92', { viewport: VIEWPORTS.mobile, fullPage: false });
});
