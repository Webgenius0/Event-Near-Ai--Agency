'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { focusRing } from '@/components/ui/focus';
import { Input } from '@/components/ui/input';
import { isNonProduction } from '@/config/env';
import { routes } from '@/config/routes';
import { apiClient } from '@/lib/api/client';
import { errorMessageKey } from '@/lib/api/errors';
import { cn } from '@/lib/utils';

/** Mock-only reset token (docs/domain-lexicon.md §7); never valid against the real API. */
const DEMO_RESET_TOKEN = 'demo-reset-token';

/** G-02 / S-02: request a reset link. The answer never reveals whether the email exists. */
export function ForgotPasswordForm({ initialEmail = '' }: { initialEmail?: string }) {
  const t = useTranslations('auth');
  const v = useTranslations('validation');
  const tr = useTranslations();
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const form = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email: z.string().trim().email(v('emailInvalid')) })),
    defaultValues: { email: initialEmail },
  });

  const submit = form.handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      await apiClient.post('/auth/password/forgot', { email: email.trim() });
      setSentTo(email.trim());
    } catch (error) {
      setFormError(tr(errorMessageKey(error) as 'errors.SERVER_ERROR', { seconds: 60 }));
    }
  });

  return (
    <div className="flex flex-col gap-base">
      <h1 className="text-2xl font-semibold">{t('forgotTitle')}</h1>
      {sentTo ? (
        <>
          <p role="status" className="rounded-md bg-status-success-bg p-md text-status-success-fg">
            {t('linkSent', { email: sentTo })}
          </p>
          {/* Demo builds only: no email is sent in Phase 1, so open the link the email would contain. */}
          {isNonProduction && (
            <Link
              href={`${routes.resetPassword}?token=${DEMO_RESET_TOKEN}&email=${encodeURIComponent(sentTo)}`}
              className={cn('inline-flex min-h-11 items-center justify-center rounded-md border border-strong px-base font-medium hover:bg-subtle', focusRing)}
            >
              {t('openDemoLink')}
            </Link>
          )}
        </>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-base">
          <p className="text-secondary">{t('forgotHint')}</p>
          {formError && <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">{formError}</p>}
          <Field id="email" label={t('email')} error={form.formState.errors.email?.message}>
            {(c) => <Input {...c} {...form.register('email')} type="email" autoComplete="email" />}
          </Field>
          <Button type="submit" isLoading={form.formState.isSubmitting}>
            {t('sendLink')}
          </Button>
        </form>
      )}
      <Link href={routes.login} className={cn('self-center rounded-sm text-brand underline-offset-4 hover:underline', focusRing)}>
        {t('backToLogin')}
      </Link>
    </div>
  );
}
