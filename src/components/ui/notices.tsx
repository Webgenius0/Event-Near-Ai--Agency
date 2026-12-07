'use client';

import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** Hidden per owner request — keep exported component so shell/auth callers stay unchanged. */
export function DemoBadge({ className }: { className?: string }) {
  void className;
  return null;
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
