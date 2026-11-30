import type { LucideIcon } from 'lucide-react';
import type * as React from 'react';

export interface Column<Row> {
  id: string;
  header: string;
  cell: (row: Row) => React.ReactNode;
  /** Contract sort field (e.g. `starts_at`). Clicking toggles `field` ↔ `-field`. */
  sortField?: string;
  className?: string;
}

export interface SelectFilter {
  /** `filter[<id>]` key from the list operation. */
  id: string;
  label: string;
  /** Dashboard look: text of the "no filter" option, e.g. "All services" (defaults to "All"). */
  allLabel?: string;
  options: readonly { value: string; label: string }[];
}

export interface TableState {
  page: number;
  perPage: number;
  /** Contract sort value, e.g. `-starts_at`. */
  sort: string | null;
  search: string;
  filters: Record<string, string>;
  /** ET calendar dates `YYYY-MM-DD` (inclusive). Converted to UTC instants for the API. */
  from: string | null;
  to: string | null;
}

export interface TableResult<Row> {
  rows: Row[] | undefined;
  meta: { page: number; per_page: number; total: number; last_page: number } | undefined;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export interface EmptyCopy {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
}
