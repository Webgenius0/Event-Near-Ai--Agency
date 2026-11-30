'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Link2Off, MailOpen, Smartphone, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, isNotFound } from '@/components/ui/state-views';
import { appDeepLink, storeLinks as configuredStoreLinks } from '@/config/app-links';
import type { StoreLinks } from '@/config/app-links';
import { appInvitePath, appResetPasswordPath } from '@/config/routes';
import { apiClient } from '@/lib/api/client';
import type { Schema } from '@/lib/api/types';
import { formatDateET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';

type InvitationPreview = Schema<'InvitationPreview'>;
type Tone = 'brand' | 'warning' | 'danger';

/** Contract `InvitationToken` minLength — shorter tokens are never valid, so no request is made. */
const MIN_TOKEN_LENGTH = 16;
const TONE: Record<Tone, { box: string; icon: string }> = {
  brand: { box: 'bg-brand-subtle', icon: 'text-icon-brand' },
  warning: { box: 'bg-status-warning-bg', icon: 'text-status-warning-fg' },
  danger: { box: 'bg-status-danger-bg', icon: 'text-status-danger-fg' },
};

/**
 * NFR-21 web fallback for app email links opened on a computer (BUG-005): "Open in the EverNear app",
 * the same link in the app scheme, and the store links (each hidden until its URL is configured, NFR-25).
 * Public, no login, noindex. https App Links / Universal Links come with the domain (Q-003).
 */
function AppLinkFallback({ intro, appUrl, stores, children }: { intro: string; appUrl: string; stores: StoreLinks; children: React.ReactNode }) {
  const t = useTranslations('appLink');
  const hasStore = stores.appStore !== null || stores.googlePlay !== null;
  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-col items-center gap-sm text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-subtle">
          <Smartphone aria-hidden className="h-6 w-6 text-icon-brand" />
        </span>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-secondary">{intro}</p>
      </div>

      {children}

      <div className="flex flex-col gap-xs">
        <a href={appUrl} className={buttonClasses({ className: 'w-full' })}>
          {t('openApp')}
        </a>
        <p className="text-center text-sm text-secondary">{t('openAppHint')}</p>
      </div>

      <section aria-labelledby="app-link-stores" className="flex flex-col gap-sm border-t pt-lg text-center">
        <h2 id="app-link-stores" className="text-base font-semibold">
          {t('getAppTitle')}
        </h2>
        {hasStore ? (
          <div className="flex flex-wrap justify-center gap-sm">
            {stores.appStore && <StoreLink href={stores.appStore} label={t('appStore')} />}
            {stores.googlePlay && <StoreLink href={stores.googlePlay} label={t('googlePlay')} />}
          </div>
        ) : (
          <p className="text-sm text-secondary">{t('storesSoon')}</p>
        )}
      </section>
    </div>
  );
}

function StoreLink({ href, label }: { href: string; label: string }) {
  // noreferrer: the page URL carries the invitation / reset token, it must not leak to the store.
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: 'secondary', className: 'min-w-0 flex-1 basis-40' })}>
      {label}
    </a>
  );
}

function Notice({ tone, icon: Icon, title, body }: { tone: Tone; icon: LucideIcon; title: string; body: string }) {
  return (
    <div className={cn('flex gap-sm rounded-md p-base', TONE[tone].box)}>
      <Icon aria-hidden className={cn('mt-0.5 h-5 w-5 shrink-0', TONE[tone].icon)} />
      <div className="flex min-w-0 flex-col gap-xs">
        <p className="break-words font-semibold">{title}</p>
        <p className="break-words text-sm text-secondary">{body}</p>
      </div>
    </div>
  );
}

/** `/auth/invite/{token}` on a computer: the companion invitation (C-01–C-04) with the agency name when valid. */
export function InvitationLinkFallback({ token, stores = configuredStoreLinks }: { token: string; stores?: StoreLinks }) {
  const t = useTranslations('appLink');
  const locale = useLocale() as AppLocale;
  const plausible = token.length >= MIN_TOKEN_LENGTH;
  const query = useQuery({
    queryKey: ['public', 'invitation', token],
    queryFn: ({ signal }) => apiClient.get<InvitationPreview>(`/auth/invitations/${encodeURIComponent(token)}`, { signal }),
    enabled: plausible,
    retry: false,
  });

  let details: React.ReactNode;
  if (!plausible || (query.isError && isNotFound(query.error))) {
    details = <Notice tone="danger" icon={Link2Off} title={t('inviteInvalidTitle')} body={t('inviteInvalidBody')} />;
  } else if (query.isError) {
    details = <ErrorState error={query.error} onRetry={() => void query.refetch()} className="py-base" />;
  } else if (!query.data) {
    details = (
      <div role="status" aria-busy="true" className="flex flex-col gap-xs rounded-md bg-brand-subtle p-base">
        <span className="sr-only">{t('inviteLoading')}</span>
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-full" />
      </div>
    );
  } else {
    details = <InvitationNotice invitation={query.data} locale={locale} />;
  }

  return (
    <AppLinkFallback intro={t('inviteIntro')} appUrl={appDeepLink(appInvitePath(token))} stores={stores}>
      {details}
    </AppLinkFallback>
  );
}

function InvitationNotice({ invitation, locale }: { invitation: InvitationPreview; locale: AppLocale }) {
  const t = useTranslations('appLink');
  const agency = invitation.agency.name;
  const email = invitation.email_masked;
  switch (invitation.status) {
    case 'pending':
      return invitation.existing_account ? (
        <Notice tone="brand" icon={UserPlus} title={t('inviteExistingTitle', { agency })} body={t('inviteExistingBody', { email })} />
      ) : (
        <Notice tone="brand" icon={UserPlus} title={t('invitePendingTitle', { agency })} body={t('invitePendingBody', { email, date: formatDateET(invitation.expires_at, locale) })} />
      );
    case 'expired':
      return <Notice tone="warning" icon={AlertTriangle} title={t('inviteExpiredTitle', { agency })} body={t('inviteExpiredBody', { agency })} />;
    case 'accepted':
      return <Notice tone="brand" icon={UserPlus} title={t('inviteAcceptedTitle', { agency })} body={t('inviteAcceptedBody')} />;
    default:
      // Withdrawn or declined: no longer open — shown like an invalid link, as in the app (C-04).
      return <Notice tone="danger" icon={Link2Off} title={t('inviteInvalidTitle')} body={t('inviteInvalidBody')} />;
  }
}

/** `/auth/reset-password?token=&email=` on a computer: the family / companion app reset link (A-10, C-08). */
export function AppResetLinkFallback({ token, email, stores = configuredStoreLinks }: { token: string | null; email: string | null; stores?: StoreLinks }) {
  const t = useTranslations('appLink');
  const complete = Boolean(token && email);
  return (
    <AppLinkFallback intro={t('resetIntro')} appUrl={appDeepLink(complete ? appResetPasswordPath(token!, email!) : '/auth/reset-password')} stores={stores}>
      {complete ? (
        <Notice tone="brand" icon={MailOpen} title={t('resetForTitle', { email: email! })} body={t('resetForBody')} />
      ) : (
        <Notice tone="danger" icon={Link2Off} title={t('resetIncompleteTitle')} body={t('resetIncompleteBody')} />
      )}
    </AppLinkFallback>
  );
}
