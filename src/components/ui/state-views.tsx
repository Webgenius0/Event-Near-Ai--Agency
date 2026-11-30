'use client';

import * as React from 'react';
import { AlertTriangle, FileQuestion, WifiOff } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** Empty state: icon + heading + sentence + at most one action (domain-lexicon §5.3). */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-sm px-base py-3xl text-center', className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-subtle">
        <Icon aria-hidden className="h-6 w-6 text-icon-brand" />
      </span>
      <h3 className="text-lg font-semibold text-primary">{title}</h3>
      <p className="max-w-md text-secondary">{body}</p>
      {action && (
        <Button variant="secondary" onClick={action.onClick} className="mt-sm">
          {action.label}
        </Button>
      )}
    </div>
  );
}

/** Error state with retry. Never shows a raw 5xx message (docs/08 §3). */
export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const t = useTranslations('errors');
  const common = useTranslations('common');
  const code = isApiError(error) ? error.code : 'SERVER_ERROR';
  const Icon = code === 'NETWORK_ERROR' ? WifiOff : AlertTriangle;
  const message =
    code === 'RATE_LIMITED'
      ? t('RATE_LIMITED', { seconds: isApiError(error) ? (error.retryAfterSeconds ?? 60) : 60 })
      : t.has(code as 'SERVER_ERROR')
        ? t(code as 'SERVER_ERROR')
        : t('SERVER_ERROR');
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-sm px-base py-3xl text-center', className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-danger-bg">
        <Icon aria-hidden className="h-6 w-6 text-status-danger-fg" />
      </span>
      <h3 className="text-lg font-semibold text-primary">{t('loadFailedTitle')}</h3>
      <p className="max-w-md text-secondary">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} className="mt-sm">
          {common('retry')}
        </Button>
      )}
    </div>
  );
}

/**
 * In-portal "Not found" (404). Also shown for another agency's records — the page never reveals that
 * a record exists elsewhere (docs/08 §3).
 */
export function NotFoundState({ backLabel, onBack, className }: { backLabel: string; onBack: () => void; className?: string }) {
  const t = useTranslations('notFound');
  return (
    <div className={cn('flex flex-col items-center gap-sm px-base py-3xl text-center', className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-subtle">
        <FileQuestion aria-hidden className="h-6 w-6 text-icon-brand" />
      </span>
      <h1 className="text-2xl font-semibold text-primary">{t('title')}</h1>
      <p className="max-w-md text-secondary">{t('body')}</p>
      <Button variant="secondary" onClick={onBack} className="mt-sm">
        {backLabel}
      </Button>
    </div>
  );
}

/** Error or 404 for a detail page, from one query error. */
export function isNotFound(error: unknown): boolean {
  return isApiError(error) && error.code === 'NOT_FOUND';
}
