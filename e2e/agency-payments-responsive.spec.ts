import { expect, test } from '@playwright/test';

/**
 * TASK-020 smoke: an Agency Admin opens payments → a payment's details, and the payments,
 * reports and settings screens fit phone, tablet and laptop widths without a horizontal page scroll
 * (G-89–G-92). The mock data lives in the tab, so navigation stays in-app after the first load.
 */
const WIDTHS = [375, 768, 1024] as const;
// ADR-018: agencies are paid directly — no Payouts screen.
const SCREENS = [
  { nav: 'Payments & Refunds', heading: 'Payments' },
  { nav: 'Reports', heading: 'Reports' },
  // G-75: the profile card's title is the agency's name.
  { nav: 'Agency Settings', heading: /^Hudson Care Companions/ },
] as const;

test('Agency Admin reviews payments; money screens fit 375 / 768 / 1024 px', async ({ page }, testInfo) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('olivia.hartman@hudsoncare.example');
  await page.getByLabel('Password').fill('EverNear-demo-2026');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/agency$/);

  await page.getByRole('link', { name: 'Payments & Refunds' }).first().click();
  await expect(page.getByRole('heading', { name: 'Payments', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'EN-1011' }).click();
  await expect(page.getByRole('heading', { name: 'Payment for EN-1011' })).toBeVisible();
  await expect(page.getByText('Paid directly to your agency').first()).toBeVisible();

  // BUG-007: also at 200 % text — the root font size is doubled (Tailwind sizes are rem, like the browser text-size setting).
  for (const textSize of ['100 %', '200 %'] as const) {
    if (textSize === '200 %') await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const s of SCREENS) {
        if (width < 1024) {
          await page.getByRole('button', { name: 'Open menu' }).click();
        }
        await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: s.nav }).click();
        await expect(page.getByRole('heading', { name: s.heading, level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${s.nav} at ${width}px, ${textSize} text`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: testInfo.outputPath(`${s.nav.toLowerCase().replace(/[^a-z]+/g, '-')}-${width}${textSize === '200 %' ? '-200' : ''}.png`), fullPage: true });
      }
    }
  }
});
