'use client';

import { FlaskConical, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** "Demo mode — no real payment" — non-production builds only (spine §4). */
export function DemoBadge({ className }: { className?: string }) {
  const t = useTranslations('common');
  return (
    <span className={cn('inline-flex items-center gap-xs rounded-full bg-status-warning-bg px-sm py-2xs text-sm font-medium text-status-warning-fg', className)}>
      <FlaskConical aria-hidden className="h-4 w-4" />
      {t('demoBadge')}
    </span>
  );
}

/** REQ-F-002.7: shown on agency screens. */
export function IsolationNotice({ className }: { className?: string }) {
  const t = useTranslations('common');
  return (
    <p className={cn('inline-flex items-center gap-xs text-sm text-secondary', className)}>
      <ShieldCheck aria-hidden className="h-4 w-4 text-icon-brand" />
      {t('isolationNotice')}
    </p>
  );
}
