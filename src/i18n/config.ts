import type { AppLocale } from '@/lib/format';

export const LOCALES = ['en', 'zh-Hans'] as const;
/** Pseudo-locale for testing (accented + 30% longer) — non-production only. */
export const PSEUDO_LOCALE = 'en-XA' as const;
export const DEFAULT_LOCALE = 'en' as const;

export function resolveLocale(value: string | undefined | null, allowPseudo: boolean): AppLocale {
  if (value === 'zh-Hans' || value?.toLowerCase().startsWith('zh')) return 'zh-Hans';
  if (allowPseudo && value === PSEUDO_LOCALE) return PSEUDO_LOCALE;
  return DEFAULT_LOCALE;
}
