import { expect, test } from '@playwright/test';

/**
 * TASK-093 `e2e-api` smoke: the Agency Dashboard session against the real Laravel API (DATA_SOURCE=api).
 * Sanctum SPA cookie session: GET /sanctum/csrf-cookie → POST /auth/login → GET /me, then logout.
 * Needs API_PROXY_TARGET pointing at a seeded API (php artisan migrate:fresh --seed); skipped without it.
 */
test.skip(!process.env.API_PROXY_TARGET, 'API_PROXY_TARGET is not set — e2e-api runs only against a local API');

const PASSWORD = 'EverNear-demo-2026';

test('Agency Admin signs in with the cookie session, reloads, and logs out', async ({ page, context }) => {
  await page.goto('/login');
  // api mode: no mock demo logins on the form.
  await expect(page.getByRole('button', { name: /Olivia Hartman/ })).toHaveCount(0);
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);
  await expect(page.getByRole('heading', { level: 1, name: /Olivia/ })).toBeVisible();

  const cookies = (await context.cookies()).map((c) => c.name);
  expect(cookies).toContain('XSRF-TOKEN');

  // The session survives a full reload (GET /me with the session cookie).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /Olivia/ })).toBeVisible();

  await page.getByRole('button', { name: /Olivia Hartman/ }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).or(page.getByRole('button', { name: 'Log out' })).first().click();
  await expect(page).toHaveURL(/\/login/);

  // The server session is gone too: a protected route sends us back to login.
  await page.goto('/agency/bookings');
  await expect(page).toHaveURL(/\/login\?next=%2Fagency%2Fbookings/);
});

test('an ended server session (401) wipes the local session and returns to login with ?next=', async ({ page, context }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);

  // Drop only the API session cookie: the role hint stays, so the page loads and the API answers 401.
  const keep = (await context.cookies()).filter((c) => !/session/i.test(c.name));
  await context.clearCookies();
  await context.addCookies(keep);
  await page.getByRole('link', { name: 'Bookings' }).first().click();
  await expect(page).toHaveURL(/\/login\?next=%2Fagency%2Fbookings/);
});

test('a family account cannot use the dashboard', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('grace.chen@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('This dashboard is for agencies and EverNear staff. Families and companions use the EverNear app.')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('wrong password shows the field error from the API', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert').or(page.getByText(/email or password/i)).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
