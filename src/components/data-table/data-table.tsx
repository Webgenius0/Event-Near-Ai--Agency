'use client';

import * as React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, Search, SearchX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { cn } from '@/lib/utils';
import { Pagination } from '@/components/dashboard/page-parts';
import { PER_PAGE_OPTIONS, hasActiveFilters } from './table-state';
import type { TableStateApi } from './table-state';
import type { Column, EmptyCopy, SelectFilter, TableResult } from './types';

export interface DataTableProps<Row> {
  /** Accessible name of the table (visually hidden caption). */
  caption: string;
  columns: readonly Column<Row>[];
  rowKey: (row: Row) => string;
  table: TableStateApi;
  result: TableResult<Row>;
  searchPlaceholder?: string;
  filters?: readonly SelectFilter[];
  dateRange?: boolean;
  /** Legend of the date range (defaults to "Visit date (ET)"). */
  dateRangeLabel?: string;
  /** CSV export of the same filters + sort. Hidden when not provided (no dead buttons). */
  onExport?: () => Promise<void>;
  empty: EmptyCopy;
  /** Copy when filters hide every row (defaults to the bookings wording). */
  noMatch?: { title: string; body: string };
  /** False when the list operation has no `filter[search]` (hides the search box). */
  searchable?: boolean;
  /**
   * `dashboard`: the Agency Dashboard look (G-08) — inline search + selects without visible labels, Export CSV on the
   * right, table in a white card with uppercase headers, "Showing 1–5 of 18 …" + page numbers inside the card.
   * `default` keeps the Phase 1 look (Super Admin until Phase 1D).
   */
  variant?: 'default' | 'dashboard';
  /** Dashboard footer text, e.g. "Showing 1–5 of 18 companions". */
  summary?: (range: { from: number; to: number; total: number }) => string;
  /** Dashboard table min width (Tailwind classes); narrower when columns hide on tablet (G-90). */
  tableMinWidth?: string;
}

const SEARCH_DEBOUNCE_MS = 300;

/**
 * The one table for every list (spine §5.2): server pagination, filters, ET date range, sort, CSV export,
 * and the loading / empty / no-match / error states. Rows are never filtered on the client.
 */
export function DataTable<Row>({
  caption,
  columns,
  rowKey,
  table,
  result,
  searchPlaceholder,
  filters = [],
  dateRange = false,
  dateRangeLabel,
  onExport,
  empty,
  noMatch,
  searchable = true,
  variant = 'default',
  summary,
  tableMinWidth = 'min-w-[56rem]',
}: DataTableProps<Row>) {
  const t = useTranslations('table');
  const { state } = table;
  const [searchDraft, setSearchDraft] = React.useState(state.search);
  const [exporting, setExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState(false);
  const uid = React.useId();

  React.useEffect(() => setSearchDraft(state.search), [state.search]);
  React.useEffect(() => {
    if (searchDraft === state.search) return;
    const id = setTimeout(() => table.setSearch(searchDraft), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [searchDraft, state.search, table]);

  const filtered = hasActiveFilters(state);
  const rows = result.rows ?? [];
  const meta = result.meta;
  const showSkeleton = result.isPending && !result.rows;
  const showError = result.isError && !result.rows;

  async function runExport() {
    if (!onExport) return;
    setExporting(true);
    setExportError(false);
    try {
      await onExport();
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  function toggleSort(field: string) {
    table.setSort(state.sort === field ? `-${field}` : field);
  }

  if (variant === 'dashboard') {
    const dash = { t, state, table, searchable, searchDraft, setSearchDraft, searchPlaceholder, filters, filtered, onExport, exporting, runExport, exportError };
    return (
      <div className="flex flex-col gap-lg">
        <DashboardToolbar {...dash} />
        <div className="flex min-w-0 flex-col rounded-2xl bg-card shadow-elevation-1-card">
          <div role="region" aria-labelledby={`${uid}-caption`} aria-busy={result.isFetching || undefined} tabIndex={0} className={cn('overflow-x-auto rounded-t-2xl', focusRing)}>
            <table className={cn('w-full border-collapse text-left', tableMinWidth, result.isFetching && result.rows && 'opacity-60 transition-opacity')}>
              <caption id={`${uid}-caption`} className="sr-only">
                {caption}
              </caption>
              <thead>
                <tr>
                  {columns.map((col) => {
                    const active = col.sortField && state.sort?.replace(/^-/, '') === col.sortField;
                    const desc = active && state.sort?.startsWith('-');
                    return (
                      <th
                        key={col.id}
                        scope="col"
                        aria-sort={active ? (desc ? 'descending' : 'ascending') : col.sortField ? 'none' : undefined}
                        className={cn('whitespace-nowrap border-b px-lg py-md text-label-s-12 uppercase tracking-wide text-secondary', col.className)}
                      >
                        {col.sortField ? (
                          <button type="button" onClick={() => toggleSort(col.sortField!)} className={cn('-mx-sm inline-flex min-h-11 items-center gap-xs rounded-sm px-sm uppercase hover:text-primary', focusRing)} aria-label={t('sortBy', { column: col.header })}>
                            {col.header}
                            {active ? desc ? <ArrowDown aria-hidden className="h-3.5 w-3.5" /> : <ArrowUp aria-hidden className="h-3.5 w-3.5" /> : <ArrowUpDown aria-hidden className="h-3.5 w-3.5" />}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {showSkeleton &&
                  Array.from({ length: Math.min(state.perPage, 6) }, (_, i) => (
                    <tr key={`sk-${i}`} className="border-b">
                      {columns.map((col) => (
                        <td key={col.id} className={cn('px-lg py-md', col.className)}>
                          <Skeleton className="h-5 w-full max-w-[10rem]" />
                        </td>
                      ))}
                    </tr>
                  ))}
                {!showSkeleton &&
                  !showError &&
                  rows.map((row) => (
                    <tr key={rowKey(row)} className="border-b hover:bg-muted">
                      {columns.map((col) => (
                        <td key={col.id} className={cn('px-lg py-md align-middle text-body-s-13 text-primary', col.className)}>
                          {col.cell(row)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
            {showSkeleton && <p className="sr-only" role="status">{t('loadingRows')}</p>}
            {showError && <ErrorState error={result.error} onRetry={result.refetch} />}
            {!showSkeleton && !showError && rows.length === 0 &&
              (filtered ? (
                <EmptyState icon={SearchX} title={noMatch?.title ?? t('noMatchTitle')} body={noMatch?.body ?? t('noMatchBody')} action={{ label: t('clearFilters'), onClick: table.clearFilters }} />
              ) : (
                <EmptyState icon={empty.icon} title={empty.title} body={empty.body} action={empty.action} />
              ))}
          </div>
          {meta && meta.total > 0 && (
            <div className="px-lg py-md">
              <Pagination
                page={meta.page}
                perPage={meta.per_page}
                total={meta.total}
                onPage={table.setPage}
                summary={summary?.({ from: (meta.page - 1) * meta.per_page + 1, to: Math.min(meta.page * meta.per_page, meta.total), total: meta.total })}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-base">
      {/* Toolbar */}
      <div className="flex flex-wrap items-end gap-md">
        {searchable && (
          <label className="flex min-w-[min(14rem,100%)] flex-1 flex-col gap-xs text-sm font-medium text-primary">
            {t('search')}
            <span className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
              <Input type="search" value={searchDraft} placeholder={searchPlaceholder} onChange={(e) => setSearchDraft(e.target.value)} className="pl-3xl" maxLength={120} />
            </span>
          </label>
        )}
        {filters.map((f) => (
          <label key={f.id} className="flex min-w-0 max-w-full flex-col gap-xs text-sm font-medium text-primary">
            {f.label}
            <Select value={state.filters[f.id] ?? ''} onChange={(e) => table.setFilter(f.id, e.target.value)}>
              <option value="">{t('all')}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </label>
        ))}
        {dateRange && (
          <fieldset className="flex flex-wrap items-end gap-sm">
            <legend className="mb-xs text-sm font-medium text-primary">{dateRangeLabel ?? t('dateRange')}</legend>
            <label className="flex flex-col gap-xs text-sm text-secondary">
              {t('from')}
              <Input type="date" value={state.from ?? ''} max={state.to ?? undefined} onChange={(e) => table.setRange(e.target.value || null, state.to)} className="w-auto" />
            </label>
            <label className="flex flex-col gap-xs text-sm text-secondary">
              {t('to')}
              <Input type="date" value={state.to ?? ''} min={state.from ?? undefined} onChange={(e) => table.setRange(state.from, e.target.value || null)} className="w-auto" />
            </label>
          </fieldset>
        )}
        <div className="ml-auto flex flex-wrap items-end gap-sm">
          {filtered && (
            <Button variant="ghost" size="sm" onClick={table.clearFilters}>
              {t('clearFilters')}
            </Button>
          )}
          {onExport && (
            <Button variant="secondary" size="sm" onClick={runExport} isLoading={exporting}>
              {!exporting && <Download aria-hidden className="h-4 w-4" />}
              {t('exportCsv')}
            </Button>
          )}
        </div>
      </div>
      {exportError && (
        <p role="alert" className="text-sm text-danger">
          {t('exportFailed')}
        </p>
      )}

      {/* Table */}
      <div
        role="region"
        aria-labelledby={`${uid}-caption`}
        aria-busy={result.isFetching || undefined}
        tabIndex={0}
        className={cn('overflow-x-auto rounded-lg border bg-card', focusRing)}
      >
        <table className={cn('w-full border-collapse text-left', tableMinWidth, result.isFetching && result.rows && 'opacity-60 transition-opacity')}>
          <caption id={`${uid}-caption`} className="sr-only">
            {caption}
          </caption>
          <thead className="bg-muted">
            <tr>
              {columns.map((col) => {
                const active = col.sortField && state.sort?.replace(/^-/, '') === col.sortField;
                const desc = active && state.sort?.startsWith('-');
                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={active ? (desc ? 'descending' : 'ascending') : col.sortField ? 'none' : undefined}
                    className={cn('whitespace-nowrap border-b px-base py-md text-sm font-semibold text-secondary', col.className)}
                  >
                    {col.sortField ? (
                      <button type="button" onClick={() => toggleSort(col.sortField!)} className={cn('-mx-sm inline-flex min-h-11 items-center gap-xs rounded-sm px-sm hover:text-primary', focusRing)} aria-label={t('sortBy', { column: col.header })}>
                        {col.header}
                        {active ? desc ? <ArrowDown aria-hidden className="h-4 w-4" /> : <ArrowUp aria-hidden className="h-4 w-4" /> : <ArrowUpDown aria-hidden className="h-4 w-4" />}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {showSkeleton &&
              Array.from({ length: Math.min(state.perPage, 8) }, (_, i) => (
                <tr key={`sk-${i}`} className="border-b last:border-b-0">
                  {columns.map((col) => (
                    <td key={col.id} className="px-base py-md">
                      <Skeleton className="h-5 w-full max-w-[10rem]" />
                    </td>
                  ))}
                </tr>
              ))}
            {!showSkeleton &&
              !showError &&
              rows.map((row) => (
                <tr key={rowKey(row)} className="border-b last:border-b-0 hover:bg-muted">
                  {columns.map((col) => (
                    <td key={col.id} className={cn('px-base py-md align-top text-primary', col.className)}>
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
        {showSkeleton && <p className="sr-only" role="status">{t('loadingRows')}</p>}
        {showError && <ErrorState error={result.error} onRetry={result.refetch} />}
        {!showSkeleton && !showError && rows.length === 0 &&
          (filtered ? (
            <EmptyState icon={SearchX} title={noMatch?.title ?? t('noMatchTitle')} body={noMatch?.body ?? t('noMatchBody')} action={{ label: t('clearFilters'), onClick: table.clearFilters }} />
          ) : (
            <EmptyState icon={empty.icon} title={empty.title} body={empty.body} action={empty.action} />
          ))}
      </div>

      {/* Pagination */}
      {meta && meta.total > 0 && (
        <nav aria-label={t('pageOf', { page: meta.page, lastPage: meta.last_page })} className="flex flex-wrap items-center justify-between gap-md">
          <p className="text-sm text-secondary" aria-live="polite">
            {t('showing', { from: (meta.page - 1) * meta.per_page + 1, to: Math.min(meta.page * meta.per_page, meta.total), total: meta.total })}
          </p>
          <div className="flex flex-wrap items-center gap-sm">
            <label className="flex items-center gap-sm text-sm text-secondary">
              {t('rowsPerPage')}
              <Select value={state.perPage} onChange={(e) => table.setPerPage(Number(e.target.value))}>
                {PER_PAGE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
            <span className="px-sm text-sm text-primary">{t('pageOf', { page: meta.page, lastPage: meta.last_page })}</span>
            <PagerButton label={t('firstPage')} disabled={meta.page <= 1} onClick={() => table.setPage(1)} icon={ChevronsLeft} />
            <PagerButton label={t('previousPage')} disabled={meta.page <= 1} onClick={() => table.setPage(meta.page - 1)} icon={ChevronLeft} />
            <PagerButton label={t('nextPage')} disabled={meta.page >= meta.last_page} onClick={() => table.setPage(meta.page + 1)} icon={ChevronRight} />
            <PagerButton label={t('lastPage')} disabled={meta.page >= meta.last_page} onClick={() => table.setPage(meta.last_page)} icon={ChevronsRight} />
          </div>
        </nav>
      )}
    </div>
  );
}

function PagerButton({ label, disabled, onClick, icon: Icon }: { label: string; disabled: boolean; onClick: () => void; icon: typeof ChevronLeft }) {
  return (
    <Button variant="secondary" size="icon" aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon aria-hidden className="h-5 w-5" />
    </Button>
  );
}

interface DashboardToolbarProps {
  t: ReturnType<typeof useTranslations<'table'>>;
  state: TableStateApi['state'];
  table: TableStateApi;
  searchable: boolean;
  searchDraft: string;
  setSearchDraft: (v: string) => void;
  searchPlaceholder?: string;
  filters: readonly SelectFilter[];
  filtered: boolean;
  onExport?: () => Promise<void>;
  exporting: boolean;
  runExport: () => Promise<void>;
  exportError: boolean;
}

/** G-08 filter row: search + selects (labels visually hidden, the first option says what it filters), Export CSV right. */
function DashboardToolbar({ t, state, table, searchable, searchDraft, setSearchDraft, searchPlaceholder, filters, filtered, onExport, exporting, runExport, exportError }: DashboardToolbarProps) {
  return (
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center gap-md">
        {searchable && (
          <label className="relative min-w-[min(14rem,100%)] flex-1 sm:max-w-80">
            <span className="sr-only">{t('search')}</span>
            <Search aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
            <Input type="search" value={searchDraft} placeholder={searchPlaceholder} onChange={(e) => setSearchDraft(e.target.value)} className="bg-card pl-3xl" maxLength={120} />
          </label>
        )}
        {filters.map((f) => (
          <label key={f.id} className="min-w-0 max-w-full">
            <span className="sr-only">{f.label}</span>
            <Select value={state.filters[f.id] ?? ''} onChange={(e) => table.setFilter(f.id, e.target.value)} className="bg-card">
              <option value="">{f.allLabel ?? t('all')}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </label>
        ))}
        {filtered && (
          <Button variant="ghost" size="sm" onClick={table.clearFilters}>
            {t('clearFilters')}
          </Button>
        )}
        {onExport && (
          <Button variant="secondary" onClick={runExport} isLoading={exporting} className="ml-auto border-brand text-brand">
            {!exporting && <Download aria-hidden className="h-4 w-4" />}
            {t('exportCsv')}
          </Button>
        )}
      </div>
      {exportError && (
        <p role="alert" className="text-sm text-danger">
          {t('exportFailed')}
        </p>
      )}
    </div>
  );
}
