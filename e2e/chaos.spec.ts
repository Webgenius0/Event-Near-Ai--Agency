import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * TASK-024 chaos pass in a real browser (layout can't be measured in jsdom). Matrix: tests/chaos/README.md.
 * - 200 % text: the root font size is doubled (Tailwind sizes are rem, like the browser's text-size setting).
 * - Very long English names: agency name and invitee name at the contract limit (120), incl. an unbroken word.
 * - Desktop deep link: a companion / family opens the invitation or app reset email on a laptop (NFR-21, BUG-005 fixed).
 * - Real double click on "Confirm request" (NFR-12) and logout → other role in the same tab (NFR-14).
 * Mock data lives in the tab, so every flow navigates in-app after the first load.
 */
const PASSWORD = 'EverNear-demo-2026';
const HUDSON = 'olivia.hartman@hudsoncare.example';
const SUPER_ADMIN = 'avery.collins@evernear.example';
const WIDTHS = [375, 768, 1280] as const;
const AGENCY_SCREENS = [
  { nav: 'Overview', heading: /^Good (morning|afternoon|evening), / },
  { nav: 'Bookings', heading: 'Bookings' },
  { nav: 'Companions', heading: 'Companions' },
  { nav: 'Schedule', heading: 'Schedule' },
  { nav: 'Messages', heading: 'Messages' },
  { nav: 'Payments & Refunds', heading: 'Payments' },
  // G-75: the profile card's title is the agency's name.
  { nav: 'Agency Settings', heading: /^Hudson Care Companions/ },
] as const;
const LONG_AGENCY = 'Hudson Care Companions of Upper Manhattan, Washington Heights and Inwood — Wolfeschlegelsteinhausenbergerdorff';
const LONG_PERSON = 'Maximiliana-Konstantina Featherstonehaugh-Wolfeschlegelsteinhausenbergerdorff Lindqvist-Papadopoulou';

async function logIn(page: Page, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  if (email === SUPER_ADMIN) {
    await page.getByLabel('Verification code').fill('246810'); // demo 2-step code (domain-lexicon §7)
    await page.getByRole('button', { name: 'Verify and continue' }).click();
  }
}

/**
 * Opens a nav entry. A link covered by another element or out of reach (regression of BUG-006: wrapped header
 * over the drawer, sidebar that doesn't scroll) is noted in [blocked] and opened anyway, so the sweep goes on.
 */
async function openNav(page: Page, width: number, label: string, blocked?: string[]) {
  if (width < 1024) await page.getByRole('button', { name: 'Open menu' }).click();
  const link = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: label, exact: true });
  try {
    await link.click({ timeout: blocked ? 3_000 : undefined });
  } catch (error) {
    if (!blocked) throw error;
    blocked.push(`${label}@${width}`);
    await link.dispatchEvent('click');
  }
}

/** Horizontal page scroll in px (> 0 = something does not fit). */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function sweepAgency(page: Page, label: string, blocked: string[] = []) {
  const failures: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const s of AGENCY_SCREENS) {
      await openNav(page, width, s.nav, blocked);
      await expect(page.getByRole('heading', { name: s.heading, level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const px = await overflow(page);
      if (px > 0) failures.push(`${s.nav}@${width}`);
      if (px > 0) test.info().annotations.push({ type: 'overflow', description: `${label}: ${s.nav} at ${width}px by ${px}px` });
    }
  }
  return failures;
}

test('200 % text: agency screens fit 375 / 768 / 1280 px and every menu link is reachable (BUG-006 / BUG-007)', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, HUDSON);
  await expect(page).toHaveURL(/\/agency$/);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const blocked: string[] = [];
  const overflowing = await sweepAgency(page, '200 %', blocked);
  expect(overflowing, 'page scrolls sideways at 200 % text (BUG-007)').toEqual([]);
  expect(blocked, 'menu links covered or out of reach at 200 % text (BUG-006)').toEqual([]);
});

test('very long English names: agency and invitee at the 120-character limit fit every width', async ({ page }) => {
  expect(LONG_AGENCY.length).toBeLessThanOrEqual(120);
  expect(LONG_PERSON.length).toBeLessThanOrEqual(120);
  await page.goto('/login');
  await logIn(page, HUDSON);
  await expect(page).toHaveURL(/\/agency$/);

  await openNav(page, 1280, 'Agency Settings');
  await page.getByRole('tab', { name: 'Information' }).click();
  const name = page.getByLabel('Agency name');
  await name.fill(LONG_AGENCY);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();

  await openNav(page, 1280, 'Companions');
  await page.getByRole('button', { name: 'Invite companion' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill('maximiliana.lindqvist@example.com');
  // G-09 has first + last name (sent together as full_name, max 120).
  const [firstName, ...rest] = LONG_PERSON.split(' ');
  await dialog.getByLabel('First name').fill(firstName!);
  await dialog.getByLabel('Last name').fill(rest.join(' '));
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText('Invitation sent to maximiliana.lindqvist@example.com')).toBeVisible();
  await page.getByRole('tab', { name: /Pending invitations/ }).click();
  await expect(page.getByText(LONG_PERSON)).toBeVisible();

  const blocked: string[] = [];
  const failures = await sweepAgency(page, 'long names', blocked);
  expect(blocked, 'menu links covered by the wrapped header (BUG-006)').toEqual([]);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await openNav(page, width, 'Companions');
    await page.getByRole('tab', { name: /Pending invitations/ }).click();
    await expect(page.getByText(LONG_PERSON)).toBeVisible();
    const px = await overflow(page);
    if (px > 0) failures.push(`long names: invitations at ${width}px overflows by ${px}px`);
  }
  expect(failures).toEqual([]);
});

test('real double click on "Confirm request": one request, one success message (BUG-004 regression)', async ({ page }) => {
  const confirms: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/agency/bookings/1001/confirm')) confirms.push(r.headers()['idempotency-key'] ?? '');
  });
  await page.goto('/login');
  await logIn(page, HUDSON);
  await expect(page).toHaveURL(/\/agency$/);
  await openNav(page, 1280, 'Bookings');
  await page.getByRole('tab', { name: /New requests/ }).click();
  await page.getByRole('link', { name: 'EN-1001' }).click();
  await expect(page.getByRole('heading', { name: 'Booking EN-1001' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm request' }).dblclick();
  const toast = page.getByText('EN-1001 confirmed. Assign a companion next.');
  await expect(toast.first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText("This booking was just updated by someone else. We've refreshed it.")).toHaveCount(0);
  // The button locks on the first click (single-flight guard): one request, one success message.
  expect(confirms.length, 'BUG-004: the second click must not send a request').toBe(1);
  await expect(toast).toHaveCount(1);
});

test('logout → Super Admin in the same tab: no agency data, and the agency host turns them away (ADR-015)', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, HUDSON);
  await expect(page).toHaveURL(/\/agency$/);
  await openNav(page, 1280, 'Bookings');
  await page.getByRole('tab', { name: /New requests/ }).click();
  await expect(page.getByRole('link', { name: 'EN-1001' })).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);

  await logIn(page, SUPER_ADMIN);
  // The Super Admin Dashboard is a separate deployment: on the agency host a super_admin gets G-05.
  await expect(page).toHaveURL(/\/access-restricted/);
  await page.goto('/agency/bookings');
  await expect(page).toHaveURL(/\/access-restricted/);
  await expect(page.getByText('EN-1001')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText('EN-1001')).toHaveCount(0);
});

test('desktop deep link: app email links open a fallback page (NFR-21, BUG-005)', async ({ page }) => {
  // A companion invitation / app reset email opened on a laptop: "Open in the EverNear app" + the same link in the
  // app scheme + both store links (set for this server in playwright.config.ts). https App Links wait for Q-003.
  const cases = [
    { path: '/auth/invite/rosa-demo-invitation-token', app: 'evernear://app/auth/invite/rosa-demo-invitation-token', detail: "This invitation link isn't valid" },
    { path: '/auth/invite/demo-invite-hudson-jordan-valid', app: 'evernear://app/auth/invite/demo-invite-hudson-jordan-valid', detail: 'Hudson Care Companions invited you' },
    {
      path: '/auth/reset-password?token=demo-reset-token&email=grace.chen%40example.com',
      app: 'evernear://app/auth/reset-password?token=demo-reset-token&email=grace.chen%40example.com',
      detail: 'This link sets a new password for grace.chen@example.com',
    },
  ];
  for (const { path, app, detail } of cases) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: /EverNear app/ })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(detail)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the EverNear app' })).toHaveAttribute('href', app);
    const stores = page.getByRole('link', { name: /App Store|Google Play/ });
    await expect(stores).toHaveCount(2);
    for (const store of await stores.all()) await expect(store).toHaveAttribute('rel', /noreferrer/);
  }
});
