import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { designSnapshot } from './design-snapshot';

/** TASK-050 — bookings G-35 – G-49 (Hudson Care Companions). */
async function logIn(page: Page, email = 'olivia.hartman@hudsoncare.example') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function openBookings(page: Page) {
  await page.getByRole('link', { name: 'Bookings' }).first().click();
  await expect(page).toHaveURL(/\/agency\/bookings/);
  await expect(page.getByRole('heading', { level: 1, name: 'Bookings' })).toBeVisible();
}

test('G-35 – G-37, G-47, G-49 bookings list views and quick view', async ({ page }) => {
  await logIn(page);
  await openBookings(page);

  // G-35 All bookings
  await expect(page.getByRole('link', { name: /^EN-\d+/ }).first()).toBeVisible();
  await designSnapshot(page, 'G-35');

  // G-47 Booking quick view drawer
  await page.getByRole('button', { name: /^Quick view of EN-/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Booking at a glance' })).toBeVisible();
  await designSnapshot(page, 'G-47', { fullPage: false });
  await page.keyboard.press('Escape');

  // G-36 New requests
  await page.getByRole('tab', { name: /New requests/ }).click();
  await expect(page.getByText(/Waiting/).first()).toBeVisible();
  await designSnapshot(page, 'G-36');

  // G-37 Bookings — Cancelled
  await page.getByRole('tab', { name: /Cancelled/ }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await designSnapshot(page, 'G-37');

  // G-49 Bookings — No results
  await page.getByRole('tab', { name: /All bookings/ }).click();
  const searchBox = page.getByPlaceholder('Reference, family, person visited or companion');
  await searchBox.fill('xyz-nonexistent-query-999');
  await expect(page.getByText('No bookings match these filters')).toBeVisible();
  await designSnapshot(page, 'G-49');
});

test('G-38 – G-46, G-48 booking details and action dialogs', async ({ page }) => {
  await logIn(page);

  // G-38 Booking details — Pending
  await page.goto('/agency/bookings/1001');
  await expect(page.getByRole('heading', { level: 1, name: /Booking EN-1001/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm request' })).toBeVisible();
  await designSnapshot(page, 'G-38');

  // G-42 Booking details — Pending with the "Confirm booking #EN-…?" dialog. The app confirms at once (no dialog,
  // see the TASK-057 bug list), so G-42 records the pending page the button is on.
  await designSnapshot(page, 'G-42', { fullPage: false });

  // G-43 Booking details — Pending with the "Decline booking" dialog (the SVG frame).
  await page.getByRole('button', { name: 'Decline request' }).click();
  await expect(page.getByRole('dialog', { name: /Decline request EN-1001/ })).toBeVisible();
  await designSnapshot(page, 'G-43', { fullPage: false });
  await page.keyboard.press('Escape');

  // G-44 Booking details — Confirmed
  await page.goto('/agency/bookings/1004');
  await expect(page.getByRole('heading', { level: 1, name: /Booking EN-1004/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assign companion' })).toBeVisible();
  await designSnapshot(page, 'G-44');

  // G-48 Booking details — Confirmed (Assign companion modal open)
  await page.getByRole('button', { name: 'Assign companion' }).click();
  await expect(page.getByRole('dialog', { name: /Assign a companion to EN-1004/ })).toBeVisible();
  await designSnapshot(page, 'G-48', { fullPage: false });
  await page.keyboard.press('Escape');

  // G-39 Booking details — Assigned
  await page.goto('/agency/bookings/1006');
  await expect(page.getByRole('heading', { level: 1, name: /Booking EN-1006/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change companion' })).toBeVisible();
  await designSnapshot(page, 'G-39');

  // G-45 Booking details — Assigned (Reschedule modal open)
  await page.getByRole('button', { name: 'Reschedule' }).click();
  await expect(page.getByRole('dialog', { name: /Reschedule EN-1006/ })).toBeVisible();
  await designSnapshot(page, 'G-45', { fullPage: false });
  await page.keyboard.press('Escape');

  // G-46 Booking details — Assigned (Cancel modal open)
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByRole('dialog', { name: /Cancel booking EN-1006/ })).toBeVisible();
  await designSnapshot(page, 'G-46', { fullPage: false });
  await page.keyboard.press('Escape');

  // G-40 Booking details — In Progress
  await page.goto('/agency/bookings/1009');
  await expect(page.getByRole('heading', { level: 1, name: /Booking EN-1009/ })).toBeVisible();
  await designSnapshot(page, 'G-40');

  // G-41 Booking details — Completed
  await page.goto('/agency/bookings/1010');
  await expect(page.getByRole('heading', { level: 1, name: /Booking EN-1010/ })).toBeVisible();
  await designSnapshot(page, 'G-41');
});
