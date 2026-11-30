'use client';

import { useCallback, useState } from 'react';
import type { ListQuery } from '@/lib/api/types';
import { addDays, etDateToUtcIso } from '@/lib/format';
import type { TableResult, TableState } from './types';

export const PER_PAGE_OPTIONS = [20, 50, 100] as const;

export function initialTableState(partial: Partial<TableState> = {}): TableState {
  return { page: 1, perPage: 20, sort: null, search: '', filters: {}, from: null, to: null, ...partial };
}

export function hasActiveFilters(state: TableState): boolean {
  return state.search.trim() !== '' || Object.values(state.filters).some(Boolean) || state.from !== null || state.to !== null;
}

/** Table state → contract list query. Dates are ET days: from 00:00 ET (inclusive) to the next 00:00 ET (exclusive). */
export function toListQuery(state: TableState): ListQuery {
  const filter: NonNullable<ListQuery['filter']> = { ...state.filters };
  if (state.search.trim()) filter.search = state.search.trim();
  if (state.from) filter.from = etDateToUtcIso(state.from);
  if (state.to) filter.to = etDateToUtcIso(addDays(state.to, 1));
  return { page: state.page, perPage: state.perPage, sort: state.sort ?? undefined, filter };
}

export interface TableStateApi {
  state: TableState;
  setPage: (page: number) => void;
  setPerPage: (perPage: number) => void;
  setSort: (sort: string | null) => void;
  setSearch: (search: string) => void;
  setFilter: (id: string, value: string) => void;
  setRange: (from: string | null, to: string | null) => void;
  clearFilters: () => void;
}

/** Any filter change goes back to page 1 (server pagination). */
export function useTableState(initial: Partial<TableState> = {}): TableStateApi {
  const [state, setState] = useState<TableState>(() => initialTableState(initial));
  const patch = useCallback((p: Partial<TableState>) => setState((s) => ({ ...s, ...p })), []);
  return {
    state,
    setPage: useCallback((page) => patch({ page }), [patch]),
    setPerPage: useCallback((perPage) => patch({ perPage, page: 1 }), [patch]),
    setSort: useCallback((sort) => patch({ sort, page: 1 }), [patch]),
    setSearch: useCallback((search) => patch({ search, page: 1 }), [patch]),
    setFilter: useCallback((id, value) => setState((s) => ({ ...s, page: 1, filters: { ...s.filters, [id]: value } })), []),
    setRange: useCallback((from, to) => patch({ from, to, page: 1 }), [patch]),
    clearFilters: useCallback(() => setState((s) => ({ ...s, page: 1, search: '', filters: {}, from: null, to: null })), []),
  };
}

/** Adapts a TanStack Query list result (`{ data, meta }`) to the DataTable's `result` prop. */
export function tableResult<Row>(query: {
  data: { data: Row[]; meta: TableResult<Row>['meta'] } | undefined;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}): TableResult<Row> {
  return {
    rows: query.data?.data,
    meta: query.data?.meta,
    isPending: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: () => void query.refetch(),
  };
}
