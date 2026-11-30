'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { focusRing } from '@/components/ui/focus';
import { toast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { applySession } from '@/lib/api/session';
import type { User } from '@/lib/api/types';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { value: 'en', labelKey: 'languageEn', lang: 'en' },
  { value: 'zh-Hans', labelKey: 'languageZh', lang: 'zh-Hans' },
] as const;

/**
 * Top-bar EN / 简中 switch (G-06). The language is the user's profile setting, so it is saved with PATCH /me,
 * then the session cookie is refreshed and the page re-renders in the new language.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saving, setSaving] = React.useState<string | null>(null);
  const current = locale.startsWith('zh') ? 'zh-Hans' : 'en';

  async function choose(value: string) {
    if (value === current || saving) return;
    setSaving(value);
    try {
      const user = await apiClient.patch<User>('/me', { language: value });
      applySession(user);
      queryClient.setQueryData(queryKeys.me, user);
      router.refresh();
    } catch {
      toast(t('languageFailed'));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div role="group" aria-label={t('languageSwitch')} aria-busy={saving !== null || undefined} className={cn('inline-flex items-center rounded-md bg-subtle p-2xs', className)}>
      {OPTIONS.map((o) => {
        const active = o.value === current;
        return (
          <button
            key={o.value}
            type="button"
            lang={o.lang}
            aria-pressed={active}
            onClick={() => void choose(o.value)}
            className={cn(
              'inline-flex min-h-10 min-w-12 items-center justify-center rounded-sm px-md text-sm font-medium transition-colors',
              active ? 'bg-card text-primary shadow-elevation-1-card' : 'text-secondary hover:text-primary',
              focusRing,
            )}
          >
            {t(o.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
