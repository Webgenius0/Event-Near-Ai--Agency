'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { focusRing } from '@/components/ui/focus';
import { Input } from '@/components/ui/input';
import { env, isNonProduction } from '@/config/env';
import { isWebRole, safeNextPath } from '@/config/routes';
import { errorMessageKey, isApiError } from '@/lib/api/errors';
import { session } from '@/lib/api/session';
import type { User } from '@/lib/api/types';
import { cn } from '@/lib/utils';

/** Mock-only demo logins (docs/domain-lexicon.md §6); hidden in production and against the real API. */
const DEMO_PASSWORD = 'EverNear-demo-2026';
const DEMO_TWO_FACTOR_CODE = '246810';
const DEMO_ACCOUNTS = [
  { email: 'olivia.hartman@hudsoncare.example', agency: 'Hudson Care Companions' },
  { email: 'kenneth.yip@lotusbridge.example', agency: 'Lotus Bridge Companions' },
  { email: 'denise.carter@harlemhearth.example', agency: 'Harlem Hearth Companions' },
] as const;
const showDemoLogins = isNonProduction && env.dataSource === 'mock';

type Step = { kind: 'credentials' } | { kind: 'two_factor'; challengeId: string };

/** G-01 / S-01 log in, S-04 2-step code. Field errors come from the API's 422 `errors`. */
export function LoginForm() {
  const t = useTranslations('auth');
  const v = useTranslations('validation');
  const tr = useTranslations();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [step, setStep] = React.useState<Step>({ kind: 'credentials' });
  const [formError, setFormError] = React.useState<string | null>(null);

  const credentials = useForm<{ email: string; password: string }>({
    resolver: zodResolver(z.object({ email: z.string().trim().email(v('emailInvalid')), password: z.string().min(1, v('passwordRequired')) })),
    defaultValues: { email: '', password: '' },
  });
  const code = useForm<{ code: string }>({
    resolver: zodResolver(z.object({ code: z.string().regex(/^\d{6}$/, v('codeInvalid')) })),
    defaultValues: { code: '' },
  });

  async function finish(user: User) {
    if (!isWebRole(user.role)) {
      await session.logout().catch(() => undefined);
      setStep({ kind: 'credentials' });
      setFormError(t('appOnly'));
      return;
    }
    router.replace(safeNextPath(next, user.role));
    router.refresh();
  }

  function showError(error: unknown, setField: (field: string, message: string) => void) {
    if (isApiError(error) && error.code === 'VALIDATION_ERROR' && Object.keys(error.fieldErrors).length) {
      for (const [field, messages] of Object.entries(error.fieldErrors)) setField(field, messages[0] ?? '');
      return;
    }
    setFormError(tr(errorMessageKey(error) as 'errors.SERVER_ERROR', { seconds: isApiError(error) ? (error.retryAfterSeconds ?? 60) : 60 }));
  }

  const submitCredentials = credentials.handleSubmit(async ({ email, password }) => {
    setFormError(null);
    try {
      const result = await session.login(email.trim(), password);
      if (result.kind === 'two_factor') {
        setStep({ kind: 'two_factor', challengeId: result.challengeId });
        return;
      }
      await finish(result.user);
    } catch (error) {
      showError(error, (field, message) => credentials.setError(field === 'password' ? 'password' : 'email', { message }));
    }
  });

  const [demoEmail, setDemoEmail] = React.useState<string | null>(null);
  async function demoLogin(email: string) {
    setFormError(null);
    setDemoEmail(email);
    credentials.setValue('email', email);
    credentials.setValue('password', DEMO_PASSWORD);
    try {
      const result = await session.login(email, DEMO_PASSWORD);
      await finish(result.kind === 'two_factor' ? await session.verifyTwoFactor(result.challengeId, DEMO_TWO_FACTOR_CODE) : result.user);
    } catch (error) {
      showError(error, (_f, message) => setFormError(message));
    } finally {
      setDemoEmail(null);
    }
  }

  const submitCode = code.handleSubmit(async ({ code: value }) => {
    if (step.kind !== 'two_factor') return;
    setFormError(null);
    try {
      await finish(await session.verifyTwoFactor(step.challengeId, value));
    } catch (error) {
      showError(error, (_f, message) => code.setError('code', { message }));
    }
  });

  if (step.kind === 'two_factor') {
    return (
      <form onSubmit={submitCode} noValidate className="flex flex-col gap-base">
        <h1 className="text-2xl font-semibold">{t('twoFactorTitle')}</h1>
        <p className="text-secondary">{t('twoFactorHint')}</p>
        {formError && <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">{formError}</p>}
        <Field id="code" label={t('code')} error={code.formState.errors.code?.message}>
          {(c) => <Input {...c} {...code.register('code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus />}
        </Field>
        <Button type="submit" isLoading={code.formState.isSubmitting}>
          {t('verify')}
        </Button>
        <Button
          variant="link"
          onClick={() => {
            code.reset();
            setFormError(null);
            setStep({ kind: 'credentials' });
          }}
        >
          {t('backToLogin')}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={submitCredentials} noValidate className="flex flex-col gap-base">
      <div className="flex flex-col gap-xs">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-secondary">{t('subtitle')}</p>
      </div>
      {formError && <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">{formError}</p>}
      <Field id="email" label={t('email')} error={credentials.formState.errors.email?.message}>
        {(c) => <Input {...c} {...credentials.register('email')} type="email" autoComplete="username" />}
      </Field>
      <Field id="password" label={t('password')} error={credentials.formState.errors.password?.message}>
        {(c) => <Input {...c} {...credentials.register('password')} type="password" autoComplete="current-password" />}
      </Field>
      <Button type="submit" isLoading={credentials.formState.isSubmitting}>
        {t('submit')}
      </Button>
      <Link href="/forgot-password" className={cn('self-center rounded-sm text-brand underline-offset-4 hover:underline', focusRing)}>
        {t('forgot')}
      </Link>
      {showDemoLogins && (
        <section aria-labelledby="demo-logins" className="flex flex-col gap-sm rounded-lg border border-dashed border-strong p-base">
          <h2 id="demo-logins" className="font-semibold">
            {t('demoLoginsTitle')}
          </h2>
          <p className="text-sm text-secondary">{t('demoLoginsHint')}</p>
          {DEMO_ACCOUNTS.map((a) => (
            <Button
              key={a.email}
              type="button"
              variant="secondary"
              isLoading={demoEmail === a.email}
              disabled={demoEmail !== null && demoEmail !== a.email}
              onClick={() => void demoLogin(a.email)}
            >
              {t('demoAgencyAdmin', { agency: a.agency })}
            </Button>
          ))}
        </section>
      )}
    </form>
  );
}
