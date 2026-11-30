import type { Page } from '@playwright/test';
import path from 'node:path';

/** Figma frame viewports (design/WEB_SCREEN_INDEX.md): desktop 1440, tablet 1024, mobile web 390 (CSS px). */
export const VIEWPORTS = {
  desktop: { width: 1440, height: 1024 },
  tablet: { width: 1024, height: 1024 },
  mobile: { width: 390, height: 844 },
} as const;

export const SNAPSHOT_DIR = path.join(__dirname, '__snapshots__');

/**
 * Web "design golden" (plan rule 8): screenshot at the frame's viewport → e2e/design/__snapshots__/<ID>.png.
 * Open it next to the frame PNG (full height) and record ✅ / ⚠️ in the task's §6 table.
 */
export async function designSnapshot(page: Page, id: string, { viewport = VIEWPORTS.desktop, fullPage = true }: { viewport?: { width: number; height: number }; fullPage?: boolean } = {}): Promise<string> {
  await page.setViewportSize(viewport);
  // The `next dev` indicator and the mock dev menu (non-production only) are not part of the frames.
  await page.addStyleTag({ content: 'nextjs-portal, [data-dev-tool] { display: none !important; }' });
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  // Frames show loaded data: wait for skeletons / busy regions (a refetch after an action) to finish. Soft wait —
  // a screen that stays busy is still captured, and the comparison shows it.
  await page
    .waitForFunction(() => !document.querySelector('.animate-pulse, [aria-busy="true"]:not(button)'), undefined, { timeout: 10_000 })
    .catch(() => undefined);
  // Let skeletons and transitions settle.
  await page.waitForTimeout(400);
  const file = path.join(SNAPSHOT_DIR, `${id}.png`);
  await page.screenshot({ path: file, fullPage, animations: 'disabled', caret: 'hide' });
  return file;
}
