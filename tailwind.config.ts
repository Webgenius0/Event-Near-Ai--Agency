import type { Config } from 'tailwindcss';
import { colors, extend } from './src/theme/tokens.generated';

// Theme values come from Figma via development/contracts/design-tokens.json (TASK-004).
// Do not add colours, spacing, radii or shadows here — change Figma, re-export, and run
// `node scripts/build-design-tokens.js`. See docs/04-design-system.md.
// The type scale and shadows are still pending the Figma export: Tailwind's default font sizes apply until then.
const config: Config = {
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    // Replaces the default palette on purpose: only EverNear colours exist (bg-indigo-500 does nothing).
    colors,
    extend: {
      ...extend,
      // next/font exposes hashed family names through CSS variables; the token families stay as fallbacks.
      fontFamily: {
        ...extend.fontFamily,
        sans: ['var(--font-outfit)', 'var(--font-noto-sc)', ...extend.fontFamily.sans],
        cjk: ['var(--font-noto-sc)', ...extend.fontFamily.cjk],
        serif: ['var(--font-fraunces)', ...extend.fontFamily.serif],
      },
    },
  },
  plugins: [],
};

export default config;
