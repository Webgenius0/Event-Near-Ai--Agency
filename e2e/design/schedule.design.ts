import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-051 — schedule, calendar & availability G-50 – G-56 (Hudson Care Companions). */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-50 – G-56 calendar, schedule, availability, assign drawer & conflict modal', async ({ page }) => {
  await logIn(page);

  // G-51 Calendar — Week (default)
  await page.getByRole('link', { name: 'Schedule' }).first().click();
  await expect(page).toHaveURL(/\/agency\/schedule/);
  await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Week', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await designSnapshot(page, 'G-51');

  // G-50 Calendar — Month
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Visits by day' })).toBeVisible();
  await designSnapshot(page, 'G-50');

  // G-52 Calendar — Day (Sat, Nov 21 has unassigned EN-1004 for G-55/G-56)
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unassigned today' })).toBeVisible();
  await designSnapshot(page, 'G-52');

  // G-55 Assign from calendar drawer. Mock dates shift with today (src/mocks/db.ts shiftDaysFor), so step from
  // today to the first day with an unassigned visit (EN-1003, J. Whitaker 11:00 AM) instead of a fixed date.
  await page.goto('/agency/schedule?view=day');
  await expect(page.getByRole('heading', { name: 'Unassigned today' })).toBeVisible();
  const unassignedCard = page.getByRole('heading', { name: 'Unassigned today' }).locator('xpath=ancestor::section[1]');
  for (let i = 0; i < 14 && (await unassignedCard.getByRole('button').count()) === 0; i += 1) {
    await page.getByRole('button', { name: 'Next day' }).click();
    await page.waitForLoadState('networkidle');
  }
  await unassignedCard.getByRole('button').first().click();
  const drawer = page.getByRole('dialog', { name: 'Assign companion' });
  await expect(drawer.getByRole('radio').first()).toBeVisible();
  await designSnapshot(page, 'G-55', { fullPage: false });

  // G-56 Schedule conflict warning modal: the conflict check is a request, so wait for its alert after each choice
  // (Daniel Okafor has a 9:00 AM – 12:00 PM visit that day).
  const radios = drawer.getByRole('radio');
  const conflictAlert = drawer.getByRole('alert').filter({ hasText: /scheduling conflict/ });
  const count = await radios.count();
  let conflictShot = false;
  for (let i = 0; i < count && !conflictShot; i += 1) {
    await radios.nth(i).click();
    const found = await conflictAlert.waitFor({ timeout: 3000 }).then(() => true, () => false);
    if (found) {
      await drawer.getByRole('button', { name: /^Assign / }).click();
      await expect(page.getByRole('dialog', { name: 'Assign anyway?' })).toBeVisible();
      await designSnapshot(page, 'G-56', { fullPage: false });
      conflictShot = true;
    }
  }
  expect(conflictShot, 'G-56 needs a companion with a conflict for the unassigned visit').toBe(true);
  await page.keyboard.press('Escape');

  // G-53 Companion schedule
  await page.goto('/agency/schedule?view=week&companion=141');
  await expect(page.getByRole('heading', { level: 1, name: /schedule$/ })).toBeVisible();
  await designSnapshot(page, 'G-53');

  // G-54 Team availability
  await page.goto('/agency/schedule/availability');
  await expect(page.getByRole('heading', { level: 1, name: 'Team availability' })).toBeVisible();
  await designSnapshot(page, 'G-54');
});
