import { expect, test } from '@playwright/test';
import { VIEWPORTS, designSnapshot } from './design-snapshot';

/**
 * TASK-044 — dashboard shell check against the reference frames. The page bodies are restyled in their own tasks
 * (TASK-046 overview, TASK-047 companions), so compare the sidebar and top bar here.
 */
test('Agency Dashboard shell — G-06, G-08, G-89, G-92', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('link', { name: 'Overview' }).first()).toHaveAttribute('aria-current', 'page');
  await designSnapshot(page, 'G-06-shell');

  await page.getByRole('link', { name: 'Companions' }).first().click();
  await expect(page).toHaveURL(/\/agency\/companions$/);
  await expect(page.getByRole('heading', { name: 'Companions', level: 1 })).toBeVisible();
  await designSnapshot(page, 'G-08-shell');

  await page.getByRole('link', { name: 'Overview' }).first().click();
  await expect(page).toHaveURL(/\/agency$/);
  await designSnapshot(page, 'G-89-shell', { viewport: VIEWPORTS.tablet });

  await page.setViewportSize(VIEWPORTS.mobile);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Main navigation' })).toBeVisible();
  await designSnapshot(page, 'G-92-shell', { viewport: VIEWPORTS.mobile, fullPage: false });
});
