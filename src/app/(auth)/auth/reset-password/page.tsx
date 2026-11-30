import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AppResetLinkFallback } from '@/components/auth/app-link-fallback';

/**
 * BUG-005 / NFR-21: family / companion app reset email link (`/auth/reset-password?token=&email=`) opened on a
 * computer. Agency and EverNear staff reset on the web at `/reset-password` (G-03 / S-03).
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('appLink');
  // The URL carries the reset token: no indexing, no referrer to other sites.
  return { title: t('resetMetaTitle'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function AppResetLinkPage({ searchParams }: { searchParams: Promise<{ token?: string; email?: string }> }) {
  const { token, email } = await searchParams;
  return <AppResetLinkFallback token={typeof token === 'string' && token ? token : null} email={typeof email === 'string' && email ? email : null} />;
}
