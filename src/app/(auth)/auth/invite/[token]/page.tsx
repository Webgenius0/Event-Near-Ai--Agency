import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InvitationLinkFallback } from '@/components/auth/app-link-fallback';

/** BUG-005 / NFR-21: companion invitation email link (`/auth/invite/{token}`) opened on a computer. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('appLink');
  // The URL carries the token: no indexing, no referrer to other sites.
  return { title: t('inviteMetaTitle'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function InvitationLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InvitationLinkFallback token={token} />;
}
