'use client';

import * as React from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { PageHeader, Pagination, PersonAvatar, SectionCard, useBreadcrumb } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { toast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import type { AvailabilityRange } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { etDateOf, etDateToUtcIso, formatDayET, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { useAgencyCompanions, useAgencySchedule } from '../hooks';
import { clipToDay, rangeFor, visibleDays } from './calendar-math';

interface BlockedDateItem {
  id: string;
  label: string;
  date: string;
}

const DEFAULT_BLOCKED_DATES: BlockedDateItem[] = [
  { id: 'thanksgiving-2026', label: 'Thanksgiving', date: '2026-11-26' },
  { id: 'christmas-2026', label: 'Christmas Day', date: '2026-12-25' },
];

/** Monday-first weekday order for G-54 table columns. */
const MON_TO_SUN = [1, 2, 3, 4, 5, 6, 0] as const;

function formatCompactRange(startMin: number, endMin: number, day: string, locale: AppLocale): string {
  const base = Date.parse(etDateToUtcIso(day));
  const s = new Date(base + startMin * 60_000).toISOString();
  const e = new Date(base + endMin * 60_000).toISOString();
  return `${formatTimeET(s, locale).replace(':00 ', ' ')}–${formatTimeET(e, locale).replace(':00 ', ' ')}`;
}

/**
 * G-54 Availability management ("Team availability"): weekly companion availability grid + agency-wide blocked dates.
 */
export function AvailabilityPage() {
  const t = useTranslations('agency.schedule');
  const nav = useTranslations('nav');
  const locale = useLocale() as AppLocale;
  const [page, setPage] = React.useState(1);
  const perPage = 4;

  const [blockOpen, setBlockOpen] = React.useState(false);
  const [blockedDates, setBlockedDates] = React.useState<BlockedDateItem[]>(DEFAULT_BLOCKED_DATES);
  const [newLabel, setNewLabel] = React.useState('');
  const [newDate, setNewDate] = React.useState('2026-12-31');

  useBreadcrumb([
    { label: nav('schedule'), href: routes.agencySchedule },
    { label: t('availabilityBreadcrumb') },
  ]);

  const today = etDateOf(new Date(clientNow()));
  const weekDays = visibleDays('week', today);
  const monFirstDays = MON_TO_SUN.map((idx) => weekDays[idx]!);
  const range = rangeFor('week', today);

  const companions = useAgencyCompanions({ page, perPage, filter: { status: 'active' } });
  const schedule = useAgencySchedule({ ...range, companionId: null });

  const items = companions.data?.data ?? [];
  const total = companions.data?.meta.total ?? 0;
  const availability = React.useMemo(() => schedule.data?.availability ?? [], [schedule.data?.availability]);

  const availabilityByCompanion = React.useMemo(() => {
    const map = new Map<string, AvailabilityRange[]>();
    for (const r of availability) {
      if (r.state !== 'available') continue;
      map.set(r.companion_id, [...(map.get(r.companion_id) ?? []), r]);
    }
    return map;
  }, [availability]);

  const dayHeaders = monFirstDays.map((d) =>
    new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', {
      timeZone: 'UTC',
      weekday: 'short',
    })
      .format(new Date(`${d}T12:00:00Z`))
      .toUpperCase(),
  );

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title={t('teamAvailabilityTitle')}
        subtitle={t('teamAvailabilitySubtitle')}
        actions={
          <Button type="button" variant="secondary" onClick={() => setBlockOpen(true)}>
            {t('blockAgencyDates')}
          </Button>
        }
      />

      {companions.isPending || schedule.isPending ? (
        <SectionCard>
          <div aria-busy className="flex flex-col gap-sm">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        </SectionCard>
      ) : companions.isError ? (
        <ErrorState error={companions.error} onRetry={() => void companions.refetch()} />
      ) : schedule.isError ? (
        <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />
      ) : (
        <SectionCard className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left">
              <thead>
                <tr className="border-b bg-subtle/40 text-caption-12 font-medium uppercase tracking-wide text-secondary">
                  <th scope="col" className="px-lg py-md">
                    {t('companionColumn').toUpperCase()}
                  </th>
                  {dayHeaders.map((h) => (
                    <th key={h} scope="col" className="px-base py-md">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((rel) => {
                  const ranges = availabilityByCompanion.get(rel.companion.id) ?? [];
                  let weeklyMinutes = 0;
                  const cells = monFirstDays.map((day) => {
                    const clips = ranges
                      .map((r) => clipToDay(r.starts_at, r.ends_at, day))
                      .filter((x): x is { start: number; end: number } => x !== null);
                    for (const c of clips) weeklyMinutes += c.end - c.start;
                    if (clips.length === 0) return '—';
                    return formatCompactRange(clips[0]!.start, clips[0]!.end, day, locale);
                  });
                  const hours = Math.round(weeklyMinutes / 60);

                  return (
                    <tr key={rel.companion.id} className="hover:bg-subtle/30">
                      <td className="px-lg py-md">
                        <Link
                          href={`${routes.agencySchedule}?view=week&companion=${rel.companion.id}`}
                          className="flex items-center gap-md hover:underline"
                        >
                          <PersonAvatar name={rel.companion.full_name} url={rel.companion.avatar_url} className="h-9 w-9" />
                          <div className="flex flex-col">
                            <span className="text-body-m-14 font-semibold text-primary">
                              {rel.companion.full_name}
                            </span>
                            <span className="text-caption-12 text-secondary">
                              {hours > 0 ? t('hoursPerWeek', { hours }) : t('notSet')}
                            </span>
                          </div>
                        </Link>
                      </td>
                      {cells.map((cell, idx) => (
                        <td key={monFirstDays[idx]} className="px-base py-md text-body-s-13 text-primary">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t px-lg py-md">
            <Pagination
              page={page}
              perPage={perPage}
              total={total}
              onPage={setPage}
              summary={t('showingCompanions', { shown: items.length, total })}
            />
          </div>
        </SectionCard>
      )}

      <SectionCard title={t('blockedDatesTitle')}>
        <ul className="divide-y">
          {blockedDates.map((item) => (
            <li key={item.id} className="flex flex-col gap-2xs py-md first:pt-0 last:pb-0">
              <span className="text-body-m-14 font-semibold text-primary">
                {item.label} · {formatDayET(etDateToUtcIso(item.date), locale)}
              </span>
              <span className="text-body-s-13 text-secondary">{t('noBookingsAccepted')}</span>
            </li>
          ))}
        </ul>
      </SectionCard>

      <Dialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        title={t('blockAgencyDates')}
        description={t('blockDatesDescription')}
      >
        <form
          className="flex flex-col gap-base"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newLabel.trim() || !newDate) return;
            setBlockedDates((prev) => [
              ...prev,
              { id: `${newDate}-${Date.now()}`, label: newLabel.trim(), date: newDate },
            ]);
            setNewLabel('');
            setBlockOpen(false);
            toast(t('blockedDateAdded'));
          }}
        >
          <Field id="block-label" label={t('blockLabelField')}>
            {(c) => (
              <Input
                {...c}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder={t('blockLabelPlaceholder')}
                required
              />
            )}
          </Field>
          <Field id="block-date" label={t('blockDateField')}>
            {(c) => (
              <Input
                {...c}
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
              />
            )}
          </Field>
          <div className="flex justify-end gap-sm">
            <Button type="button" variant="secondary" onClick={() => setBlockOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit">{t('saveBlockedDate')}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
