'use client';

import * as React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { homePathForRole, isWebRole, routes } from '@/config/routes';
import { session } from '@/lib/api/session';
import { useSessionStore } from '@/stores/session.store';

/** G-05 Access restricted: wrong role for this portal. Never says whether a record exists. */
export function AccessRestricted() {
  const t = useTranslations('access');
  const router = useRouter();
  const user = useSessionStore((s) => s.user);
  const [busy, setBusy] = React.useState(false);

  async function switchAccount() {
    setBusy(true);
    try {
      await session.logout();
    } catch {
      // Session already gone: continue to login.
    } finally {
      router.replace(routes.login);
      router.refresh();
    }
  }

  return (
    <div className="flex flex-col items-center gap-base text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-warning-bg">
        <ShieldAlert aria-hidden className="h-6 w-6 text-status-warning-fg" />
      </span>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-secondary">{t('body')}</p>
      <div className="flex w-full flex-col gap-sm">
        {user && isWebRole(user.role) && <Button onClick={() => router.replace(homePathForRole(user.role as 'agency_admin' | 'super_admin'))}>{t('goHome')}</Button>}
        <Button variant="secondary" onClick={switchAccount} isLoading={busy}>
          {t('switchAccount')}
        </Button>
      </div>
    </div>
  );
}
