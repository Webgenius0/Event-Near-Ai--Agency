'use client';

import * as React from 'react';
import { CheckCircle2, CreditCard, Unlink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { toast } from '@/components/ui/toast';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { useAgencyMutation, useStripeAccount } from '../hooks';

/** Dynamic Stripe account / API keys configuration for the session agency. */
export function StripeAccountView() {
  const t = useTranslations('agency.payments');
  const query = useStripeAccount();
  const data = query.data;

  const [accountId, setAccountId] = React.useState('');
  const [publishableKey, setPublishableKey] = React.useState('');
  const [secretKey, setSecretKey] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!data) return;
    setAccountId(data.stripe_account_id ?? '');
    setPublishableKey(data.publishable_key ?? '');
    setSecretKey('');
  }, [data]);

  const save = useAgencyMutation(
    () =>
      agencyRepository.saveStripeAccount({
        stripe_account_id: accountId.trim() || null,
        publishable_key: publishableKey.trim() || null,
        secret_key: secretKey.trim() || null,
      }),
    () => t('stripeSaved'),
  );

  const disconnect = useAgencyMutation(
    () => agencyRepository.disconnectStripeAccount(),
    () => t('stripeDisconnected'),
  );

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-base">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const connected = data?.status === 'enabled' || Boolean(data?.charges_enabled);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);
    save.mutate(undefined, {
      onSuccess: () => {
        setSecretKey('');
        void query.refetch();
      },
      onError: (error) => {
        if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
          setFieldErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])));
          return;
        }
        setFormError(isApiError(error) ? error.message : t('stripeError'));
      },
    });
  }

  return (
    <div className="flex flex-col gap-lg">
      <SectionCard
        titleId="stripe-account-title"
        title={t('stripeSetupTitle')}
        subtitle={t('stripeSetupSubtitle')}
        action={
          <span
            className={
              connected
                ? 'inline-flex items-center gap-xs rounded-full bg-status-success-bg px-sm py-2xs text-caption-12 font-medium text-status-success-fg'
                : 'inline-flex items-center gap-xs rounded-full bg-subtle px-sm py-2xs text-caption-12 font-medium text-secondary'
            }
          >
            {connected ? <CheckCircle2 aria-hidden className="h-3.5 w-3.5" /> : <CreditCard aria-hidden className="h-3.5 w-3.5" />}
            {connected ? t('stripeStatusConnected') : t('stripeStatusNotConnected')}
          </span>
        }
      >
        <form onSubmit={submit} className="flex max-w-xl flex-col gap-base" noValidate>
          {formError && (
            <p role="alert" className="rounded-md bg-status-danger-bg px-md py-sm text-body-s-13 text-status-danger-fg">
              {formError}
            </p>
          )}
          <Field id="stripe-account-id" label={t('stripeAccountIdLabel')} hint={t('stripeAccountIdHint')} error={fieldErrors.stripe_account_id}>
            {(c) => (
              <Input
                {...c}
                autoComplete="off"
                placeholder="acct_1234567890"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              />
            )}
          </Field>
          <Field id="stripe-publishable-key" label={t('stripePublishableKeyLabel')} hint={t('stripePublishableKeyHint')} error={fieldErrors.publishable_key}>
            {(c) => (
              <Input
                {...c}
                autoComplete="off"
                placeholder="pk_test_..."
                value={publishableKey}
                onChange={(e) => setPublishableKey(e.target.value)}
              />
            )}
          </Field>
          <Field
            id="stripe-secret-key"
            label={t('stripeSecretKeyLabel')}
            hint={data?.has_secret_key ? t('stripeSecretKeySavedHint') : t('stripeSecretKeyHint')}
            error={fieldErrors.secret_key}
          >
            {(c) => (
              <Input
                {...c}
                type="password"
                autoComplete="off"
                placeholder={data?.has_secret_key ? '••••••••••••••••' : 'sk_test_...'}
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
              />
            )}
          </Field>
          <div className="flex flex-wrap items-center gap-sm pt-xs">
            <Button type="submit" isLoading={save.isPending}>
              {t('stripeSaveButton')}
            </Button>
            {connected && (
              <Button
                type="button"
                variant="secondary"
                isLoading={disconnect.isPending}
                onClick={() =>
                  disconnect.mutate(undefined, {
                    onSuccess: () => {
                      setAccountId('');
                      setPublishableKey('');
                      setSecretKey('');
                      void query.refetch();
                    },
                    onError: (err) => toast(isApiError(err) ? err.message : t('stripeError')),
                  })
                }
              >
                <Unlink aria-hidden className="h-4 w-4" />
                {t('stripeDisconnectButton')}
              </Button>
            )}
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
