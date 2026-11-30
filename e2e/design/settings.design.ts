import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-055 — agency settings G-75 – G-82 and the notification panel G-83. */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-75 – G-82 agency settings tabs', async ({ page }) => {
  await logIn(page);

  // G-75 Agency profile
  await page.getByRole('link', { name: 'Agency Settings' }).first().click();
  await expect(page).toHaveURL(/\/agency\/settings/);
  await expect(page.getByRole('heading', { level: 1, name: /^Hudson Care Companions/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'About' })).toBeVisible();
  await designSnapshot(page, 'G-75');

  const sections = [
    { id: 'G-76', tab: 'Information', heading: 'Agency information' },
    { id: 'G-77', tab: 'Logo', heading: 'Logo' },
    { id: 'G-78', tab: 'Contact & address', heading: 'Contact & address' },
    { id: 'G-79', tab: 'Service areas', heading: 'Service areas' },
    { id: 'G-80', tab: 'Operating hours', heading: 'Operating hours' },
    { id: 'G-81', tab: 'Service settings', heading: 'Service settings' },
    { id: 'G-82', tab: 'Account', heading: 'Account settings' },
  ] as const;
  for (const s of sections) {
    await page.getByRole('tab', { name: s.tab }).click();
    await expect(page.getByRole('heading', { level: 1, name: s.heading })).toBeVisible();
    await expect(page.getByRole('tabpanel')).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await designSnapshot(page, s.id);
  }
});

test('G-83 notification panel opens from the bell', async ({ page }) => {
  await logIn(page);
  await page.getByRole('button', { name: /unread notifications/ }).click();
  const panel = page.getByRole('dialog', { name: 'Notifications' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('listitem').first()).toBeVisible();
  await designSnapshot(page, 'G-83', { fullPage: false });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});
