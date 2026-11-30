import { expect, test } from '@playwright/test';

/**
 * TASK-018 smoke (spine §6): an Agency Admin confirms a pending request and assigns a companion.
 * EN-1001 is pending with "Let the agency choose"; Mei L. is already booked then (hard conflict), Rosa D. is free.
 * The mock data lives in the tab, so the flow uses in-app navigation after the first page load.
 */
test('Agency Admin confirms a pending booking and assigns a companion', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);

  await page.getByRole('link', { name: 'View new requests' }).click();
  await expect(page).toHaveURL(/\/agency\/bookings\?view=requests/);
  await expect(page.getByRole('tab', { name: /New requests/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('link', { name: 'EN-1001' }).click();

  await expect(page.getByRole('heading', { name: 'Booking EN-1001' })).toBeVisible();
  await expect(page.getByText('Paid · held by EverNear')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm request' }).click();
  await expect(page.getByText('EN-1001 confirmed. Assign a companion next.')).toBeVisible();

  await page.getByRole('button', { name: 'Assign companion' }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign a companion to EN-1001' });
  await dialog.getByRole('radio', { name: /Mei Lin/ }).check();
  await expect(dialog.getByText('Mei Lin is not available at this time. Choose another companion or time.')).toBeVisible();
  await dialog.getByRole('radio', { name: /Rosa Delgado/ }).check();
  await expect(dialog.getByText('Rosa Delgado is free at this time.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Assign companion' }).click();

  await expect(page.getByText('Rosa D. assigned to EN-1001.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change companion' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Companion assigned' }).first()).toBeVisible();
});
