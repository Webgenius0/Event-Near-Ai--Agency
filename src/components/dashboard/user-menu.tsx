'use client';

import * as React from 'react';
import { ChevronDown, LogOut, Settings } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { cn } from '@/lib/utils';
import { InitialsAvatar } from './initials-avatar';

export interface UserMenuProps {
  name: string;
  roleLabel: string;
  settingsHref: string;
  onLogout: () => void;
  loggingOut?: boolean;
}

/** Top-bar account button (G-06 "JR Jordan Rivera · Agency Admin ⌄") with a small menu: settings, log out. */
export function UserMenu({ name, roleLabel, settingsHref, onLogout, loggingOut = false }: UserMenuProps) {
  const t = useTranslations('dashboard');
  const common = useTranslations('common');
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
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn('flex min-h-11 items-center gap-sm rounded-md px-xs text-left hover:bg-subtle', focusRing)}
      >
        <InitialsAvatar name={name} />
        <span className="hidden min-w-0 flex-col lg:flex">
          <span className="max-w-40 truncate text-sm font-semibold text-primary">{name}</span>
          <span className="truncate text-xs text-secondary">{roleLabel}</span>
        </span>
        {/* WCAG 2.5.3: the accessible name starts with the visible name; "Account menu" is added for screen readers. */}
        <span className="sr-only">{t('accountMenu')}</span>
        <ChevronDown aria-hidden className={cn('hidden h-4 w-4 text-icon-default transition-transform lg:block', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={t('accountMenu')} className="absolute right-0 top-full z-30 mt-xs flex w-56 flex-col rounded-md border bg-card p-xs shadow-elevation-2-popover">
          <Link
            href={settingsHref}
            role="menuitem"
            onClick={() => setOpen(false)}
            className={cn('flex min-h-11 items-center gap-sm rounded-sm px-md text-sm text-primary hover:bg-subtle', focusRing)}
          >
            <Settings aria-hidden className="h-4 w-4 text-icon-default" />
            {t('agencySettings')}
          </Link>
          <button
            type="button"
            role="menuitem"
            disabled={loggingOut}
            onClick={onLogout}
            className={cn('flex min-h-11 items-center gap-sm rounded-sm px-md text-left text-sm text-primary hover:bg-subtle disabled:opacity-60', focusRing)}
          >
            <LogOut aria-hidden className="h-4 w-4 text-icon-default" />
            {common('logout')}
          </button>
        </div>
      )}
    </div>
  );
}
