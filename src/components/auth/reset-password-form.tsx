'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Link2Off } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { focusRing } from '@/components/ui/focus';
import { Input } from '@/components/ui/input';
import { routes } from '@/config/routes';
import { apiClient } from '@/lib/api/client';
import { errorMessageKey, isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';

type Stage = 'form' | 'invalid' | 'done';
const linkClass = cn('inline-flex min-h-11 items-center justify-center rounded-md px-base font-medium', focusRing);

/**
 * G-03 / S-03 set a new password from the emailed link (`/reset-password?token=&email=`) → G-04 / S-04 success.
 * An invalid, used or expired link (server 422 on `token`) offers a new link. Link expiry is the server's (README §8.8).
 */
export function ResetPasswordForm({ token, email }: { token: string | null; email: string | null }) {
  const t = useTranslations('auth');
  const v = useTranslations('validation');
  const tr = useTranslations();
  const [stage, setStage] = React.useState<Stage>(token && email ? 'form' : 'invalid');
  const [formError, setFormError] = React.useState<string | null>(null);
  const form = useForm<{ password: string; confirmation: string }>({
    resolver: zodResolver(
      z
        .object({
          password: z.string().min(8, v('passwordTooShort')).regex(/\d/, v('passwordNeedsNumber')),
          confirmation: z.string().min(1, v('required')),
        })
        .refine((d) => d.password === d.confirmation, { path: ['confirmation'], message: v('passwordsDoNotMatch') }),
    ),
    defaultValues: { password: '', confirmation: '' },
  });

  const submit = form.handleSubmit(async ({ password, confirmation }) => {
    setFormError(null);
    try {
      await apiClient.post('/auth/password/reset', { email, token, password, password_confirmation: confirmation });
      setStage('done');
    } catch (error) {
      if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
        if (error.fieldErrors.token || error.fieldErrors.email) return setStage('invalid');
        if (error.fieldErrors.password) form.setError('password', { message: error.fieldErrors.password[0] });
        if (error.fieldErrors.password_confirmation) form.setError('confirmation', { message: error.fieldErrors.password_confirmation[0] });
        return;
      }
      setFormError(tr(errorMessageKey(error) as 'errors.SERVER_ERROR', { seconds: isApiError(error) ? (error.retryAfterSeconds ?? 60) : 60 }));
    }
  });

  if (stage === 'invalid') {
    return (
      <div className="flex flex-col items-center gap-base text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-danger-bg">
          <Link2Off aria-hidden className="h-6 w-6 text-status-danger-fg" />
        </span>
        <h1 className="text-2xl font-semibold">{t('resetInvalidTitle')}</h1>
        <p className="text-secondary">{t('resetInvalidBody')}</p>
        <Link href={email ? `${routes.forgotPassword}?email=${encodeURIComponent(email)}` : routes.forgotPassword} className={cn(linkClass, 'w-full bg-action-primary text-on-brand hover:bg-action-primary-pressed')}>
          {t('requestNewLink')}
        </Link>
        <Link href={routes.login} className={cn(linkClass, 'text-brand hover:underline')}>
          {t('backToLogin')}
        </Link>
      </div>
    );
  }

  if (stage === 'done') {
    return (
      <div role="status" className="flex flex-col items-center gap-base text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-success-bg">
          <CheckCircle2 aria-hidden className="h-6 w-6 text-status-success-fg" />
        </span>
        <h1 className="text-2xl font-semibold">{t('resetDoneTitle')}</h1>
        <p className="text-secondary">{t('resetDoneBody')}</p>
        <Link href={routes.login} className={cn(linkClass, 'w-full bg-action-primary text-on-brand hover:bg-action-primary-pressed')}>
          {t('submit')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-base">
      <div className="flex flex-col gap-xs">
        <h1 className="text-2xl font-semibold">{t('resetTitle')}</h1>
        <p className="text-secondary">{t('resetHint', { email: email ?? '' })}</p>
      </div>
      {formError && (
        <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">
          {formError}
        </p>
      )}
      <Field id="new-password" label={t('newPassword')} hint={t('passwordRule')} error={form.formState.errors.password?.message}>
        {(c) => <Input {...c} {...form.register('password')} type="password" autoComplete="new-password" />}
      </Field>
      <Field id="confirm-password" label={t('confirmPassword')} error={form.formState.errors.confirmation?.message}>
        {(c) => <Input {...c} {...form.register('confirmation')} type="password" autoComplete="new-password" />}
      </Field>
      <Button type="submit" isLoading={form.formState.isSubmitting}>
        {t('savePassword')}
      </Button>
    </form>
  );
}
