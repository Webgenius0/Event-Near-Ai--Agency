import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-047 — companions G-08 – G-20 (Hudson Care Companions; G-20 = Harlem Hearth, a new agency). */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  // Let the first dashboard load finish before a direct navigation (a goto during the redirect is aborted).
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
async function openCompanions(page: Page) {
  await page.getByRole('link', { name: 'Companions' }).first().click();
  await expect(page).toHaveURL(/\/agency\/companions$/);
  await expect(page.getByRole('tab', { name: /^All/ })).toBeVisible();
}

test('G-08 – G-12 list, invite, pending invitations, resend', async ({ page }) => {
  await logIn(page);
  await openCompanions(page);
  await expect(page.getByRole('link', { name: 'View Mei Lin' })).toBeVisible();
  await designSnapshot(page, 'G-08');

  await page.getByRole('button', { name: 'Invite companion' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite a companion' });
  await dialog.getByLabel('First name').fill('Wei');
  await dialog.getByLabel('Last name').fill('Zhang');
  await dialog.getByLabel('Email').fill('wei.zhang@example.com');
  await designSnapshot(page, 'G-09', { fullPage: false });

  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText('Invitation sent to wei.zhang@example.com')).toBeVisible();
  await designSnapshot(page, 'G-10', { fullPage: false });

  await page.reload();
  await page.getByRole('tab', { name: /^Pending invitations/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pending invitations' })).toBeVisible();
  await designSnapshot(page, 'G-11');

  await page.getByRole('button', { name: /^Resend invitation to / }).first().click();
  await expect(page.getByRole('dialog', { name: /^Resend invitation to / })).toBeVisible();
  await designSnapshot(page, 'G-12', { fullPage: false });
});

test('G-16 reactivate from the list', async ({ page }) => {
  await logIn(page);
  await openCompanions(page);
  await page.getByRole('tab', { name: /^Suspended/ }).click();
  await page.getByRole('button', { name: 'More actions for Luis Ortega' }).click();
  await page.getByRole('menuitem', { name: 'Reactivate' }).click();
  await expect(page.getByRole('dialog', { name: 'Reactivate Luis Ortega?' })).toBeVisible();
  await designSnapshot(page, 'G-16', { fullPage: false });
});

test('G-13 – G-15, G-17 – G-19 companion profile', async ({ page }) => {
  await logIn(page);
  await page.goto('/agency/companions/149');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await designSnapshot(page, 'G-13');

  await page.getByRole('tab', { name: /^Documents/ }).click();
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible();
  await designSnapshot(page, 'G-14');

  await page.getByRole('button', { name: /^Preview / }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await designSnapshot(page, 'G-15', { fullPage: false });
  await page.keyboard.press('Escape');

  await page.goto('/agency/companions/141');
  await page.getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByRole('dialog', { name: /^Suspend / })).toBeVisible();
  await designSnapshot(page, 'G-17', { fullPage: false });
  await page.keyboard.press('Escape');

  // Mei Lin has visits this week (richer G-18 / G-19 than a brand-new companion).
  await page.getByRole('tab', { name: 'Availability' }).click();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(page.getByText(/^(Closed|Open)/).first()).toBeVisible();
  await designSnapshot(page, 'G-18');

  await page.getByRole('tab', { name: 'Booking history' }).click();
  await expect(page.getByText('Visits completed')).toBeVisible();
  await designSnapshot(page, 'G-19');

});

test('G-20 companions — empty (new agency)', async ({ page }) => {
  await logIn(page, 'denise.carter@harlemhearth.example');
  await page.getByRole('link', { name: 'Companions' }).first().click();
  await expect(page.getByText('No companions yet')).toBeVisible();
  await designSnapshot(page, 'G-20');
});
