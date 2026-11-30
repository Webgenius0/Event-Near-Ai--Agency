'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { focusRing } from './focus';

export interface TabItem {
  id: string;
  label: string;
  /** Optional count badge (e.g. documents to review). */
  count?: number;
}

/**
 * WAI-ARIA tabs (manual activation): ←/→/Home/End move focus and select. Panels are rendered by the caller
 * with `tabPanelProps(id)` so each panel is labelled by its tab.
 */
export function Tabs({ items, value, onChange, label, className }: { items: readonly TabItem[]; value: string; onChange: (id: string) => void; label: string; className?: string }) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const last = items.length - 1;
    const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1) : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    const target = items[next]!;
    onChange(target.id);
    refs.current[target.id]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className={cn('flex gap-xs overflow-x-auto border-b', className)}>
      {items.map((item, index) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={selected}
            aria-controls={`panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              '-mb-px inline-flex min-h-11 shrink-0 items-center gap-xs whitespace-nowrap border-b-2 px-base font-medium transition-colors',
              focusRing,
              selected ? 'border-action-primary text-brand' : 'border-transparent text-secondary hover:text-primary',
            )}
          >
            {item.label}
            {item.count !== undefined && item.count > 0 && (
              <span className="rounded-full bg-status-brand-bg px-sm text-sm text-status-brand-fg">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function tabPanelProps(id: string) {
  return { role: 'tabpanel' as const, id: `panel-${id}`, 'aria-labelledby': `tab-${id}`, tabIndex: 0 };
}
