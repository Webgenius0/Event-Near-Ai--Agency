'use client';

import * as React from 'react';
import { Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { focusRing } from '@/components/ui/focus';
import { cn } from '@/lib/utils';

export type RowMenuItem = { label: string; href: string; danger?: boolean } | { label: string; onSelect: () => void; danger?: boolean };

/** Table row "⋯" menu (G-08): opens below the button, closes on Esc / outside click / choice. */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const menuId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;
  const itemClass = (danger?: boolean) => cn('flex min-h-11 w-full items-center rounded-sm px-md text-left text-body-s-13 hover:bg-subtle', danger ? 'text-danger' : 'text-primary', focusRing);
  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn('inline-flex h-11 w-11 items-center justify-center rounded-md text-icon-default hover:bg-subtle', focusRing)}
      >
        <Ellipsis aria-hidden className="h-4 w-4" />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={label} className="absolute right-0 top-full z-30 mt-2xs flex w-48 flex-col rounded-md border bg-card p-xs shadow-elevation-2-popover">
          {items.map((item) =>
            'href' in item ? (
              <Link key={item.label} role="menuitem" href={item.href} onClick={() => setOpen(false)} className={itemClass(item.danger)}>
                {item.label}
              </Link>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={itemClass(item.danger)}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
