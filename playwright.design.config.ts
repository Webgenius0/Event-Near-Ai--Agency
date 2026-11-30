import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** `npm run test:design` — Figma design snapshots (Phase 1C rule 8) into e2e/design/__snapshots__/. */
export default defineConfig({
  ...base,
  testDir: './e2e/design',
  testMatch: '**/*.design.ts',
  testIgnore: [],
});
