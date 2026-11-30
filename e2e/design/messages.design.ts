import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-052 — messages G-57 – G-61. */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-57 – G-61 conversations, family/companion booking chats, joined thread & empty', async ({ page }) => {
  await logIn(page);

  // G-57 Conversations list
  await page.getByRole('link', { name: 'Messages' }).first().click();
  await expect(page).toHaveURL(/\/agency\/messages/);
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await designSnapshot(page, 'G-57');

  // G-58 Family booking chat (9001 = Pending/Confirmed without companion)
  await page.goto('/agency/messages/9001');
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await designSnapshot(page, 'G-58');

  // G-59 Companion booking chat (Companions tab active + 9006)
  await page.goto('/agency/messages/9006');
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await page.getByRole('tab', { name: 'Companions' }).click();
  await designSnapshot(page, 'G-59');

  // G-60 Thread — Companion joined (All tab + 9006 showing joined divider)
  await page.getByRole('tab', { name: 'All' }).click();
  await expect(page.getByText(/joined the conversation/)).toBeVisible();
  await designSnapshot(page, 'G-60');
});

test('G-61 messages empty state', async ({ page }) => {
  await logIn(page, 'denise.carter@harlemhearth.example');
  await page.getByRole('link', { name: 'Messages' }).first().click();
  await expect(page.getByRole('heading', { name: 'No conversations yet' })).toBeVisible();
  await designSnapshot(page, 'G-61');
});
