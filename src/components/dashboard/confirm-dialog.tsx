'use client';

import * as React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { cn } from '@/lib/utils';

const tones = {
  success: 'bg-status-success-bg text-status-success-fg',
  brand: 'bg-brand-subtle text-icon-brand',
  danger: 'bg-status-danger-bg text-status-danger-fg',
} as const;

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: LucideIcon;
  tone?: keyof typeof tones;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  busy?: boolean;
  destructive?: boolean;
  /** Shown under the buttons when the action failed. */
  error?: string | null;
}

/**
 * Centred confirm card (G-12 "Resend invitation to …?", G-16 "Reactivate …?"): tinted icon circle, title, body,
 * a full-width confirm button and a text "Cancel". Esc / scrim / Cancel close it.
 */
export function ConfirmDialog({ open, onOpenChange, icon: Icon, tone = 'success', title, body, confirmLabel, cancelLabel, onConfirm, busy = false, destructive = false, error }: ConfirmDialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-neutral-900/50" />
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-base overflow-y-auto rounded-2xl bg-card p-xl text-center shadow-elevation-3-modal">
          <span aria-hidden className={cn('inline-flex h-12 w-12 items-center justify-center rounded-full', tones[tone])}>
            <Icon className="h-5 w-5" />
          </span>
          <RadixDialog.Title className="text-heading-h4-16 font-semibold text-primary">{title}</RadixDialog.Title>
          <RadixDialog.Description className="text-body-s-13 text-secondary">{body}</RadixDialog.Description>
          <div className="flex w-full flex-col gap-xs pt-xs">
            <Button variant={destructive ? 'destructive' : 'primary'} isLoading={busy} onClick={onConfirm} className="w-full">
              {confirmLabel}
            </Button>
            <RadixDialog.Close className={cn('min-h-11 rounded-md text-body-m-14 font-medium text-brand hover:underline', focusRing)}>{cancelLabel}</RadixDialog.Close>
          </div>
          {error && (
            <p role="alert" className="text-body-s-13 text-danger">
              {error}
            </p>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
