import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-053 — payments & refunds G-62 – G-68. */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-62 – G-67 payments, details, transactions, refunds & financial summary', async ({ page }) => {
  await logIn(page);

  // G-62 Payment records
  await page.getByRole('link', { name: 'Payments & Refunds' }).first().click();
  await expect(page).toHaveURL(/\/agency\/payments/);
  await expect(page.getByRole('heading', { level: 1, name: /Payments & refunds/ })).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
  await designSnapshot(page, 'G-62');

  // G-64 Transaction history
  await page.getByRole('tab', { name: 'Transactions' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await designSnapshot(page, 'G-64');

  // G-65 Refund records
  await page.getByRole('tab', { name: 'Refunds' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await designSnapshot(page, 'G-65');

  // G-67 Financial summary
  await page.getByRole('tab', { name: 'Summary' }).click();
  await expect(page.getByText('Recorded value per week')).toBeVisible();
  await designSnapshot(page, 'G-67');

  // G-63 Payment details
  await page.goto('/agency/payments/7001');
  await expect(page.getByRole('heading', { level: 1, name: /Payment for EN-/ })).toBeVisible();
  await designSnapshot(page, 'G-63');

  // G-66 Refund details (payment with refund)
  await page.goto('/agency/payments/7017');
  await expect(page.getByRole('heading', { level: 1, name: /Payment for EN-/ })).toBeVisible();
  await designSnapshot(page, 'G-66');
});

