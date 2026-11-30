'use client';

import { AlarmClock, Hourglass } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { Booking } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { formatElapsed } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { isOverdueFinish, waitingMinutes } from './timing';

const badge = 'inline-flex items-center gap-2xs whitespace-nowrap rounded-full px-sm py-2xs text-sm font-medium';

/** NFR-23 "Waiting 5 h" on a new request. */
export function WaitingBadge({ booking, className }: { booking: Booking; className?: string }) {
  const t = useTranslations('agency.bookings');
  const locale = useLocale() as AppLocale;
  const minutes = waitingMinutes(booking, clientNow());
  if (minutes === null) return null;
  return (
    <span className={cn(badge, 'bg-status-warning-bg text-status-warning-fg', className)}>
      <Hourglass aria-hidden className="h-4 w-4" />
      {t('waiting', { time: formatElapsed(minutes, locale) })}
    </span>
  );
}

/** NFR-20 "Overdue finish" on a visit still in progress after its scheduled end. */
export function OverdueBadge({ booking, className }: { booking: Booking; className?: string }) {
  const t = useTranslations('agency.bookings');
  if (!isOverdueFinish(booking, clientNow())) return null;
  return (
    <span className={cn(badge, 'bg-status-danger-bg text-status-danger-fg', className)}>
      <AlarmClock aria-hidden className="h-4 w-4" />
      {t('overdueFinish')}
    </span>
  );
}
