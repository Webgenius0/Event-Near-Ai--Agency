'use client';

import * as React from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { cn } from '@/lib/utils';

/** Page title row (G-06 "Good morning, Jordan" · G-08 "Companions"): title + subtitle left, actions right. */
export function PageHeader({ title, subtitle, actions, titleId }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; titleId?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-base">
      <div className="flex min-w-0 flex-col gap-xs">
        <h1 id={titleId} className="text-heading-h1-24 font-semibold text-primary">
          {title}
        </h1>
        {subtitle && <p className="text-body-m-14 text-secondary">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-md">{actions}</div>}
    </div>
  );
}

/** White card with the Figma card radius and shadow (G-06 chart / table cards). */
export function SectionCard({ title, subtitle, action, children, className, titleId }: { title?: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; titleId?: string }) {
  return (
    <section aria-labelledby={title ? titleId : undefined} className={cn('flex min-w-0 flex-col gap-base rounded-2xl bg-card p-lg shadow-elevation-1-card', className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-base">
          <div className="flex min-w-0 flex-col gap-2xs">
            {title && (
              <h2 id={titleId} className="text-heading-h4-16 font-semibold text-primary">
                {title}
              </h2>
            )}
            {subtitle && <p className="text-caption-12 text-secondary">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export type StatTrend = 'up' | 'neutral';

/**
 * KPI card (G-06): label, tinted icon tile, big number, hint ("+26 this month" in green when `trend` is up).
 * With `href` the whole card opens the matching list.
 */
export function StatCard({ label, value, hint, icon: Icon, trend = 'neutral', loading = false, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: LucideIcon; trend?: StatTrend; loading?: boolean; href?: string }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-sm">
        <p className="text-body-s-13 text-secondary">{label}</p>
        <span aria-hidden className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-brand bg-brand-subtle text-icon-brand">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      {loading ? (
        <span aria-hidden className="h-9 w-16 animate-pulse rounded-sm bg-subtle" />
      ) : (
        <p className="text-display-28 font-semibold text-primary">{value}</p>
      )}
      {hint && <p className={cn('text-caption-12', trend === 'up' ? 'text-status-success-fg' : 'text-secondary')}>{hint}</p>}
    </>
  );
  const card = 'flex min-h-36 min-w-0 flex-col gap-sm rounded-2xl bg-card p-lg shadow-elevation-1-card';
  return href ? (
    <Link href={href} className={cn(card, 'transition-colors hover:bg-muted', focusRing)}>
      {body}
    </Link>
  ) : (
    <div className={card}>{body}</div>
  );
}

export interface UnderlineTab {
  id: string;
  label: string;
  count?: number;
}

/** Text tabs with a rose underline on the active one and the count in brackets (G-08 "All (18)"). */
export function UnderlineTabs({ label, items, value, onChange }: { label: string; items: UnderlineTab[]; value: string; onChange: (id: string) => void }) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (delta: number) => {
    const i = items.findIndex((t) => t.id === value);
    const next = items[(i + delta + items.length) % items.length];
    if (!next) return;
    onChange(next.id);
    refs.current[next.id]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-xl overflow-x-auto border-b">
      {items.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={active}
            aria-controls={`panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') move(1);
              if (e.key === 'ArrowLeft') move(-1);
            }}
            className={cn(
              '-mb-px min-h-11 whitespace-nowrap border-b-2 px-2xs text-body-m-14 transition-colors',
              active ? 'border-action-primary font-medium text-brand' : 'border-transparent text-secondary hover:text-primary',
              focusRing,
            )}
          >
            {tab.count === undefined ? tab.label : `${tab.label} (${tab.count})`}
          </button>
        );
      })}
    </div>
  );
}

/** Page numbers with gaps (1 2 3 … 9) — current page first, last, and one each side. */
export function pageList(page: number, pages: number): (number | 'gap')[] {
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  if (page <= 3) [2, 3].forEach((p) => p <= pages && keep.add(p));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev > 1) out.push('gap');
    out.push(p);
  });
  return out;
}

/** Table footer (G-08): "Showing 1–5 of 18 …" left, ‹ 1 2 3 … 4 › right. */
export function Pagination({ page, perPage, total, onPage, summary }: { page: number; perPage: number; total: number; onPage: (page: number) => void; summary?: string }) {
  const t = useTranslations('dashboard');
  const pages = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  const box = cn('inline-flex h-11 min-w-11 items-center justify-center rounded-md text-body-s-13', focusRing);
  return (
    <nav aria-label={t('pagination')} className="flex flex-wrap items-center justify-between gap-base">
      <p className="text-body-s-13 text-secondary">{summary ?? t('showing', { from, to, total })}</p>
      <ul className="flex items-center gap-xs">
        <li>
          <button type="button" aria-label={t('previousPage')} disabled={page <= 1} onClick={() => onPage(page - 1)} className={cn(box, 'border bg-card text-primary disabled:opacity-40')}>
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </button>
        </li>
        {pageList(page, pages).map((p, i) =>
          p === 'gap' ? (
            <li key={`gap-${i}`} aria-hidden className="px-xs text-secondary">
              …
            </li>
          ) : (
            <li key={p}>
              <button
                type="button"
                aria-label={t('page', { page: p })}
                aria-current={p === page ? 'page' : undefined}
                onClick={() => onPage(p)}
                className={cn(box, p === page ? 'bg-action-primary font-semibold text-on-brand' : 'text-primary hover:bg-subtle')}
              >
                {p}
              </button>
            </li>
          ),
        )}
        <li>
          <button type="button" aria-label={t('nextPage')} disabled={page >= pages} onClick={() => onPage(page + 1)} className={cn(box, 'border bg-card text-primary disabled:opacity-40')}>
            <ChevronRight aria-hidden className="h-4 w-4" />
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Row of list filters (G-08): search + selects on the left, one action (Export CSV) on the right. */
export function FilterBar({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-md">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-md">{children}</div>
      {action}
    </div>
  );
}

/** Blue information banner (G-21 "Only your agency can see these records", G-23 "Shared by the family …"). */
export function InfoBanner({ title, body, className }: { title: string; body?: string; className?: string }) {
  return (
    <div className={cn('flex items-start gap-sm rounded-xl bg-status-info-bg px-base py-md', className)}>
      <Info aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-status-info-fg" />
      <div className="flex flex-col gap-2xs">
        <p className="text-body-m-14 font-medium text-status-info-fg">{title}</p>
        {body && <p className="text-body-s-13 text-secondary">{body}</p>}
      </div>
    </div>
  );
}

/** Warning/alert banner (G-28 "Allowed services only", G-31 "Not available in V1"). */
export function AlertBanner({ title, body, className }: { title: string; body?: string; className?: string }) {
  return (
    <div className={cn('flex items-start gap-sm rounded-xl bg-amber-50 border border-amber-200/60 px-base py-md text-amber-900', className)}>
      <AlertTriangle aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-amber-600" />
      <div className="flex flex-col gap-2xs">
        <p className="text-body-m-14 font-medium text-amber-900">{title}</p>
        {body && <p className="text-body-s-13 text-amber-800/90">{body}</p>}
      </div>
    </div>
  );
}
