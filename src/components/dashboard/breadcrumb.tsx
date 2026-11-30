'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { cn } from '@/lib/utils';

export interface Crumb {
  label: string;
  href?: string;
}

interface BreadcrumbContextValue {
  items: Crumb[] | null;
  setItems: (items: Crumb[] | null) => void;
}

const BreadcrumbContext = React.createContext<BreadcrumbContextValue>({ items: null, setItems: () => {} });

/** Holds the page-set breadcrumb for the top bar. Pages without one get the shell's default. */
export function BreadcrumbProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Crumb[] | null>(null);
  const value = React.useMemo(() => ({ items, setItems }), [items]);
  return <BreadcrumbContext.Provider value={value}>{children}</BreadcrumbContext.Provider>;
}

/** A page sets its own breadcrumb trail (e.g. "Companions / Ana Lopez"); cleared when the page unmounts. */
export function useBreadcrumb(items: Crumb[] | null): void {
  const { setItems } = React.useContext(BreadcrumbContext);
  const key = JSON.stringify(items);
  React.useEffect(() => {
    setItems(items);
    return () => setItems(null);
    // `key` is the stable identity of `items`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setItems]);
}

/** Top-bar trail (G-06 "Hudson Care Companions / Overview"): earlier crumbs secondary, the current page primary. */
export function Breadcrumb({ fallback }: { fallback: Crumb[] }) {
  const t = useTranslations('dashboard');
  const { items } = React.useContext(BreadcrumbContext);
  const trail = items && items.length > 0 ? items : fallback;
  return (
    <nav aria-label={t('breadcrumb')} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-xs text-sm">
        {trail.map((c, i) => {
          const last = i === trail.length - 1;
          return (
            <li key={`${c.label}-${i}`} className={cn('flex min-w-0 items-center gap-xs', !last && 'hidden md:flex')}>
              {c.href && !last ? (
                <Link href={c.href} className={cn('truncate rounded-xs text-secondary hover:text-primary', focusRing)}>
                  {c.label}
                </Link>
              ) : (
                <span className={cn('truncate', last ? 'font-medium text-primary' : 'text-secondary')} aria-current={last ? 'page' : undefined}>
                  {c.label}
                </span>
              )}
              {!last && (
                <span aria-hidden className="text-tertiary">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
