'use client';

import * as React from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { create } from 'zustand';
import { cn } from '@/lib/utils';
import { focusRing } from './focus';

/** Success feedback after a mutation (04-experience-spec §3). Errors stay inline next to the action. */
interface Toast {
  id: number;
  message: string;
}

interface ToastState {
  toasts: Toast[];
  show: (message: string) => void;
  dismiss: (id: number) => void;
}

let counter = 0;
const AUTO_DISMISS_MS = 6000;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  show: (message) => {
    const id = ++counter;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message }] }));
    if (typeof window !== 'undefined') window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), AUTO_DISMISS_MS);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (message: string) => useToastStore.getState().show(message);

export function Toaster() {
  const t = useTranslations('common');
  const { toasts, dismiss } = useToastStore();
  return (
    <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed bottom-base right-base z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-sm">
      {toasts.map((item) => (
        <div key={item.id} className="pointer-events-auto flex items-start gap-sm rounded-md border bg-card p-md shadow-lg">
          <CheckCircle2 aria-hidden className="mt-2xs h-5 w-5 shrink-0 text-status-success-fg" />
          <p className="flex-1 text-sm text-primary">{item.message}</p>
          <button type="button" aria-label={t('close')} onClick={() => dismiss(item.id)} className={cn('-m-sm flex h-11 w-11 items-center justify-center rounded-md text-icon-default hover:bg-subtle', focusRing)}>
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
