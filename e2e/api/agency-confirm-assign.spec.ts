import { expect, test } from '@playwright/test';

/**
 * TASK-093 `e2e-api` smoke: the TASK-018 flow (confirm a pending request, assign a companion) against the real API.
 * The seeder loads the same fixtures as the mocks: EN-1001 is pending, Mei Lin is booked then (hard conflict) and
 * Rosa Delgado is free. The flow writes to the database, so reseed before each run:
 *   FIXTURES_LARGE=true php artisan migrate:fresh --seed   (the 1,200-booking set holds Mei Lin's clash, as in the mocks)
 * Skipped without API_PROXY_TARGET.
 */
test.skip(!process.env.API_PROXY_TARGET, 'API_PROXY_TARGET is not set — e2e-api runs only against a local API');

test('Agency Admin confirms a pending booking and assigns a companion (real API)', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);

  await page.getByRole('link', { name: 'View new requests' }).click();
  await expect(page).toHaveURL(/\/agency\/bookings\?view=requests/);
  const request = page.getByRole('link', { name: 'EN-1001' });
  await expect(request, 'EN-1001 is no longer pending — reseed the API (FIXTURES_LARGE=true php artisan migrate:fresh --seed)').toBeVisible();
  await request.click();

  await expect(page.getByRole('heading', { name: 'Booking EN-1001' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: /^Paid$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm request' }).click();
  await expect(page.getByText('EN-1001 confirmed. Assign a companion next.')).toBeVisible();

  await page.getByRole('button', { name: 'Assign companion' }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign a companion to EN-1001' });
  await dialog.getByRole('radio', { name: /Mei Lin/ }).check();
  await expect(dialog.getByText('Mei Lin is not available at this time. Choose another companion or time.')).toBeVisible();
  await dialog.getByRole('radio', { name: /Rosa Delgado/ }).check();
  // The API also checks the weekly hours (Mon–Fri 8 AM – 2 PM ET for Rosa); the mock only checks one-off blocks.
  // The seed shift moves EN-1001 to another weekday each day, so Rosa is either free or a soft "outside usual hours".
  const acknowledge = dialog.getByRole('checkbox', { name: "I've checked this time with Rosa Delgado" });
  await expect(dialog.getByText('Rosa Delgado is free at this time.').or(acknowledge)).toBeVisible();
  if (await acknowledge.isVisible()) await acknowledge.check();
  await dialog.getByRole('button', { name: 'Assign companion' }).click();

  await expect(page.getByText('Rosa D. assigned to EN-1001.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change companion' })).toBeVisible();

  // Persisted on the server: a full reload reads the booking back from the API.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Booking EN-1001' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change companion' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Companion assigned' }).first()).toBeVisible();
});
