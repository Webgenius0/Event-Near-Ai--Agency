'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { agencyBookingPath } from '@/config/routes';
import type { AvailabilityRange } from '@/lib/api/types';
import { addDays, etDateOf, etDateToUtcIso, etLocalToUtcIso, etTimeOf, formatDateET, formatDayET, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useCompanionAvailability } from '../hooks';

const FIRST_HOUR = 8;
const LAST_HOUR = 20;
const HOUR_PX = 48;

const blockClass: Record<AvailabilityRange['state'], string> = {
  available: 'border-l-4 border-status-success-fg bg-status-success-bg text-status-success-fg',
  booked: 'border-l-4 border-status-assigned-fg bg-status-assigned-bg text-status-assigned-fg',
  unavailable: 'border-l-4 border-neutral-300 bg-status-neutral-bg text-status-neutral-fg',
};

/** Sunday of the ET week that contains `date` (the frame's week starts on Sunday). */
function sundayOf(date: string): string {
  return addDays(date, -new Date(`${date}T12:00:00Z`).getUTCDay());
}
const minutesOf = (iso: string) => {
  const [h, m] = etTimeOf(iso).split(':').map(Number) as [number, number];
  return h * 60 + m;
};

/**
 * G-18 availability as offered to this agency, in ET: this week's open hours, unavailable dates and a week calendar.
 * Another agency's visits and the companion's own blocks show only as "Unavailable" — no reason, family or booking
 * (REQ-F-002.4); the agency can't edit them (the companion sets availability, C-27 – C-31).
 */
export function AvailabilityPanel({ companionId, initialFrom }: { companionId: string; initialFrom?: string }) {
  const t = useTranslations('agency.availability');
  const locale = useLocale() as AppLocale;
  const [weekStart, setWeekStart] = React.useState(() => sundayOf(initialFrom ?? etDateOf()));
  const weekEnd = addDays(weekStart, 7);
  const ranges = useCompanionAvailability(companionId, etDateToUtcIso(weekStart), etDateToUtcIso(weekEnd));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const byDay = React.useMemo(() => {
    const map = new Map<string, AvailabilityRange[]>();
    for (const r of ranges.data ?? []) {
      const d = etDateOf(new Date(r.starts_at));
      map.set(d, [...(map.get(d) ?? []), r]);
    }
    return map;
  }, [ranges.data]);
  const unavailable = (ranges.data ?? []).filter((r) => r.state === 'unavailable');

  const nav = (
    <div className="flex items-center gap-sm">
      <Button variant="secondary" size="icon" aria-label={t('previousWeek')} onClick={() => setWeekStart(addDays(weekStart, -7))}>
        <ChevronLeft aria-hidden className="h-5 w-5" />
      </Button>
      <span className="min-w-[11rem] text-center text-body-s-13 font-medium text-primary" aria-live="polite">
        {t('range', { from: formatDayET(etDateToUtcIso(weekStart), locale), to: formatDayET(etDateToUtcIso(addDays(weekEnd, -1)), locale) })}
      </span>
      <Button variant="secondary" size="icon" aria-label={t('nextWeek')} onClick={() => setWeekStart(addDays(weekStart, 7))}>
        <ChevronRight aria-hidden className="h-5 w-5" />
      </Button>
    </div>
  );

  if (ranges.isError) return <ErrorState error={ranges.error} onRetry={() => void ranges.refetch()} />;

  return (
    <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-lg">
        <SectionCard titleId="week-open-title" title={t('weekTitle')}>
          {ranges.isPending ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <dl className="grid grid-cols-[6rem_1fr] gap-x-md gap-y-sm">
              {days.map((d) => {
                const open = (byDay.get(d) ?? []).filter((r) => r.state === 'available');
                return (
                  <React.Fragment key={d}>
                    <dt className="text-body-m-14 font-medium text-primary">{formatDayET(etDateToUtcIso(d), locale).split(',')[0]}</dt>
                    <dd className="text-body-s-13">
                      {open.length === 0 ? (
                        <span className="text-secondary">{t('closed')}</span>
                      ) : (
                        <span className="flex flex-col">
                          {open.map((r) => (
                            <span key={r.starts_at} className="text-primary">
                              {t('open')} · {formatTimeET(r.starts_at, locale)} – {formatTimeET(r.ends_at, locale)}
                            </span>
                          ))}
                        </span>
                      )}
                    </dd>
                  </React.Fragment>
                );
              })}
            </dl>
          )}
        </SectionCard>
        <SectionCard titleId="unavailable-title" title={t('unavailableTitle')}>
          {ranges.isPending ? (
            <Skeleton className="h-16 w-full" />
          ) : unavailable.length === 0 ? (
            <p className="text-body-s-13 text-secondary">{t('noUnavailable')}</p>
          ) : (
            <ul className="flex flex-col">
              {unavailable.map((r) => (
                <li key={r.starts_at} className="border-b py-sm last:border-b-0">
                  <p className="text-body-m-14 font-medium text-primary">{formatDateET(r.starts_at, locale)}</p>
                  <p className="text-caption-12 text-secondary">
                    {formatTimeET(r.starts_at, locale)} – {formatTimeET(r.ends_at, locale)} · {t('state.unavailable')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard titleId="week-grid-title" title={t('calendarTitle')} action={nav} className="p-0 [&>div:first-child]:px-lg [&>div:first-child]:pt-lg">
        {ranges.isPending ? (
          <div className="px-lg pb-lg">
            <p className="sr-only" role="status">
              {t('loading')}
            </p>
            <Skeleton className="h-96 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="grid min-w-[44rem] grid-cols-[4rem_repeat(7,minmax(0,1fr))] border-t">
              <div />
              {days.map((d) => (
                <div key={d} className="border-l px-sm py-sm text-center text-body-s-13 font-medium text-primary">
                  {formatDayET(etDateToUtcIso(d), locale)}
                </div>
              ))}
              <div className="relative border-t" style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}>
                {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
                  <span key={i} className="absolute right-sm text-caption-12 text-secondary" style={{ top: i * HOUR_PX + 2 }}>
                    {formatTimeET(etLocalToUtcIso(weekStart, `${String(FIRST_HOUR + i).padStart(2, '0')}:00`), locale)}
                  </span>
                ))}
              </div>
              {days.map((d) => (
                <ol key={d} aria-label={formatDateET(etDateToUtcIso(d), locale)} className="relative border-l border-t" style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}>
                  {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
                    <span key={i} aria-hidden className="absolute inset-x-0 border-t border-neutral-100" style={{ top: i * HOUR_PX }} />
                  ))}
                  {(byDay.get(d) ?? []).map((r) => {
                    const from = Math.max(minutesOf(r.starts_at), FIRST_HOUR * 60);
                    const sameDay = etDateOf(new Date(r.ends_at)) === d;
                    const to = Math.min(sameDay ? minutesOf(r.ends_at) : 24 * 60, LAST_HOUR * 60);
                    if (to <= from) return null;
                    const label = `${formatTimeET(r.starts_at, locale)} – ${formatTimeET(r.ends_at, locale)} · ${t(`state.${r.state}`)}`;
                    const style = { top: ((from - FIRST_HOUR * 60) / 60) * HOUR_PX + 1, height: ((to - from) / 60) * HOUR_PX - 2 };
                    const body = (
                      <>
                        <span className="block font-medium">{formatTimeET(r.starts_at, locale)} – {formatTimeET(r.ends_at, locale)}</span>
                        <span className="block">{t(`state.${r.state}`)}</span>
                      </>
                    );
                    return (
                      <li key={`${r.starts_at}-${r.state}`} className="absolute inset-x-1" style={style}>
                        {r.state === 'booked' && r.booking_id ? (
                          <Link href={agencyBookingPath(r.booking_id)} aria-label={label} className={cn('block h-full overflow-hidden rounded-sm px-xs py-2xs text-caption-12 hover:opacity-90', blockClass[r.state], focusRing)}>
                            {body}
                          </Link>
                        ) : (
                          <span aria-label={label} className={cn('block h-full overflow-hidden rounded-sm px-xs py-2xs text-caption-12', blockClass[r.state])}>
                            {body}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              ))}
            </div>
          </div>
        )}
        <p className="px-lg pb-lg text-caption-12 text-secondary">{t('etNote')}</p>
      </SectionCard>
    </div>
  );
}
