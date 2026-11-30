import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * TASK-023 accessibility audit (spine §5.3, WCAG 2.2 AA): axe-core on every web route in a real browser
 * (contrast and layout can't be measured in jsdom), at laptop and phone width, EN and 简中.
 * Mock data lives in the tab, so after the first load every route is opened in-app (client navigation).
 *
 * Findings that are already filed are listed in KNOWN with their ticket; anything else fails. When a
 * ticket is fixed its entry must be removed (the "known findings still reproduce" check turns red).
 */
const AXE = join(__dirname, '../node_modules/axe-core/axe.min.js'); // devDependency, same version eslint-plugin-jsx-a11y uses
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const PASSWORD = 'EverNear-demo-2026';
const HUDSON = 'olivia.hartman@hudsoncare.example';
const SUPER_ADMIN = 'avery.collins@evernear.example';
const LOTUS = 'kenneth.yip@lotusbridge.example'; // profile language zh-Hans
const WIDTHS = [1280, 375] as const;

/** Filed findings: `rule` on `route` → ticket. Empty = none filed. */
const KNOWN: Record<string, string> = {};

const SIGNED_OUT = [
  '/login',
  '/forgot-password',
  '/reset-password?token=demo-reset-token&email=olivia.hartman%40hudsoncare.example',
  '/reset-password',
  '/auth/invite/demo-invite-hudson-jordan-valid',
  '/auth/reset-password?token=demo-reset-token&email=grace.chen%40example.com',
  '/access-restricted',
];

/** Routes plus "open the first row" detail pages (the ids differ per tenant, so they're found, not typed). */
const AGENCY = {
  pages: ['/agency', '/agency/bookings', '/agency/bookings?view=requests', '/agency/companions', '/agency/families', '/agency/services', '/agency/services/new', '/agency/schedule', '/agency/messages', '/agency/payments', '/agency/reports', '/agency/settings', '/agency/notifications'],
  details: ['/agency/bookings', '/agency/companions', '/agency/families', '/agency/services', '/agency/messages', '/agency/payments'],
};

type Finding = { key: string; impact: string | null; help: string; targets: string[] };

async function logIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  if (email === SUPER_ADMIN) {
    await page.getByLabel('Verification code').fill('246810'); // demo 2-step code (domain-lexicon §7)
    await page.getByRole('button', { name: 'Verify and continue' }).click();
  }
  await page.waitForURL(/\/agency(\/|$)/);
  await settled(page);
}

/** Client-side navigation (keeps the in-tab mock session), then waits until no skeleton is left. */
async function go(page: Page, path: string) {
  await page.evaluate((p) => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push(p), path);
  await page.waitForURL((url) => url.pathname + url.search === path || url.pathname === path.split('?')[0]);
  await settled(page);
}

async function settled(page: Page) {
  await expect(page.locator('main h1, h1').first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

async function audit(page: Page, route: string): Promise<Finding[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(async (tags) => {
    const axe = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; impact: string | null; help: string; nodes: { target: string[] }[] }[] }> } }).axe;
    return axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
  }, TAGS);
  return result.violations.map((v) => ({ key: `${v.id} @ ${route.split('?')[0]}`, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
}

const report = (all: Finding[]) => all.map((f) => `${f.key} [${f.impact}] ${f.help} → ${f.targets.join(' | ')}`).join('\n');

async function sweep(page: Page, routes: string[], details: string[], findings: Finding[], tag: string) {
  for (const route of routes) {
    await go(page, route);
    findings.push(...(await audit(page, `${tag} ${route}`)));
  }
  for (const list of details) {
    await go(page, list);
    const first = page.locator('main table a[href], main ul a[href^="/"], main [role="list"] a[href^="/"]').first();
    await first.click();
    await page.waitForURL((url) => url.pathname !== list);
    await settled(page);
    findings.push(...(await audit(page, `${tag} ${list}/[id]`)));
  }
}

function check(findings: Finding[]) {
  const unknown = findings.filter((f) => !KNOWN[f.key]);
  expect(unknown, `axe found WCAG 2.2 AA violations:\n${report(unknown)}`).toEqual([]);
  return new Set(findings.map((f) => f.key));
}

const seen = new Set<string>();

for (const width of WIDTHS) {
  test(`signed-out pages pass axe at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const findings: Finding[] = [];
    for (const route of SIGNED_OUT) {
      await page.goto(route);
      await settled(page);
      findings.push(...(await audit(page, `${width} ${route}`)));
    }
    check(findings).forEach((k) => seen.add(k));
  });

  test(`agency portal passes axe at ${width} px (every page + one details page per list)`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: 900 });
    await logIn(page, HUDSON);
    const findings: Finding[] = [];
    await sweep(page, AGENCY.pages, AGENCY.details, findings, String(width));
    check(findings).forEach((k) => seen.add(k));
  });

}

test('简中: agency portal passes axe (Lotus Bridge admin, profile language zh-Hans)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await logIn(page, LOTUS);
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
  const findings: Finding[] = [];
  await sweep(page, AGENCY.pages, [], findings, 'zh');
  check(findings).forEach((k) => seen.add(k));
});

test('known findings still reproduce (remove an entry when its ticket is fixed)', () => {
  const stale = Object.keys(KNOWN).filter((k) => !seen.has(k));
  expect(stale, 'fixed — remove from KNOWN').toEqual([]);
});
