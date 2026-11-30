'use client';

import { useTranslations } from 'next-intl';
import { DemoBadge } from '@/components/ui/notices';
import { isNonProduction } from '@/config/env';

export function AuthFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations('common');
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-xl bg-app-web p-base">
      <div className="flex flex-col items-center gap-sm">
        <span className="text-3xl font-semibold text-brand">{t('appName')}</span>
        {isNonProduction && <DemoBadge />}
      </div>
      <div className="w-full max-w-md rounded-lg border bg-card p-xl">{children}</div>
    </main>
  );
}
