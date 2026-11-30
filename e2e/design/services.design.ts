import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-049 — services G-27 – G-33 (Hudson Care Companions). */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('G-27 – G-33 services screens and modals', async ({ page }) => {
  await logIn(page);

  // G-27 Services list
  await page.getByRole('link', { name: 'Services' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Services' })).toBeVisible();
  await expect(page.getByText('Afternoon companionship visit')).toBeVisible();
  await designSnapshot(page, 'G-27');

  // G-31 Service categories
  await page.getByRole('link', { name: 'Categories' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Service categories' })).toBeVisible();
  await designSnapshot(page, 'G-31');

  // G-28 Create service
  await page.goto('/agency/services/new');
  await expect(page.getByRole('heading', { level: 1, name: 'Create service' })).toBeVisible();
  await designSnapshot(page, 'G-28');

  // G-30 Service details
  await page.goto('/agency/services/201');
  await expect(page.getByRole('heading', { level: 1, name: /Afternoon companionship visit/ })).toBeVisible();
  await designSnapshot(page, 'G-30');

  // G-32 Companion eligibility
  await page.goto('/agency/services/201/eligibility');
  await expect(page.getByRole('heading', { level: 1, name: /Who can deliver/ })).toBeVisible();
  await designSnapshot(page, 'G-32');

  // G-29 Edit service
  await page.goto('/agency/services/201/edit');
  await expect(page.getByRole('heading', { level: 1, name: 'Edit service' })).toBeVisible();
  await designSnapshot(page, 'G-29');

  // G-33 Deactivate confirm modal
  await page.goto('/agency/services/201');
  await page.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await designSnapshot(page, 'G-33');
});
