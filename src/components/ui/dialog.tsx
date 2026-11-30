'use client';

import * as React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { focusRing } from './focus';

/** Accessible modal (focus trap, Esc, labelled) on Radix Dialog. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations('common');
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-neutral-900/50" />
        <RadixDialog.Content
          className={cn('fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-card p-xl', className)}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className="mb-base flex items-start justify-between gap-base">
            <RadixDialog.Title className="text-lg font-semibold text-primary">{title}</RadixDialog.Title>
            <RadixDialog.Close className={cn('-m-sm flex h-11 w-11 items-center justify-center rounded-md text-icon-default hover:bg-subtle', focusRing)} aria-label={t('close')}>
              <X aria-hidden className="h-5 w-5" />
            </RadixDialog.Close>
          </div>
          {description && <RadixDialog.Description className="mb-base text-secondary">{description}</RadixDialog.Description>}
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
