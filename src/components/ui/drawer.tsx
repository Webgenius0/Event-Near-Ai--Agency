'use client';

import * as React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { focusRing } from './focus';

/** Side sheet (quick view) on Radix Dialog: focus trap, Esc, labelled. Full width on phones. */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const t = useTranslations('common');
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-neutral-900/50" />
        <RadixDialog.Content
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-card"
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className="flex items-start justify-between gap-base border-b p-xl">
            <div className="flex min-w-0 flex-col gap-2xs">
              <RadixDialog.Title className="text-lg font-semibold text-primary">{title}</RadixDialog.Title>
              {description && <RadixDialog.Description className="text-sm text-secondary">{description}</RadixDialog.Description>}
            </div>
            <RadixDialog.Close className={cn('-m-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-icon-default hover:bg-subtle', focusRing)} aria-label={t('close')}>
              <X aria-hidden className="h-5 w-5" />
            </RadixDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-xl">{children}</div>
          {footer && <div className="flex flex-wrap gap-sm border-t p-xl">{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
