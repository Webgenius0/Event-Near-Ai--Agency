'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { isApiError } from '@/lib/api/errors';
import { meRepository } from '@/lib/api/repositories/me.repository';

/** ADR-017 / ADR-022: forced first-login password change when `user.must_change_password` is true. */
export function ForcePasswordChange({ onDone }: { onDone: () => void }) {
  const t = useTranslations('agency.settings');
  const errors = useTranslations('errors');
  const queryClient = useQueryClient();
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<{ password?: string; password_confirmation?: string }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: { password?: string; password_confirmation?: string } = {};
    if (password.length < 8 || !/\d/.test(password)) local.password = t('newPasswordInvalid');
    if (confirm !== password) local.password_confirmation = t('passwordMismatch');
    setFieldErrors(local);
    setFormError(null);
    if (Object.keys(local).length) return;

    setSaving(true);
    try {
      await meRepository.changePassword({ password, password_confirmation: confirm });
      toast(t('passwordSaved'));
      await queryClient.invalidateQueries();
      onDone();
    } catch (error) {
      if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
        setFieldErrors({
          password: error.fieldErrors.password?.[0],
          password_confirmation: error.fieldErrors.password_confirmation?.[0],
        });
      } else {
        setFormError(isApiError(error) ? error.message : errors('SERVER_ERROR'));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-base py-xl">
      <SectionCard
        titleId="force-password-title"
        title={t('setOwnPasswordTitle')}
        subtitle={t('setOwnPasswordBody')}
        action={
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-subtle text-icon-brand">
            <Lock aria-hidden className="h-4 w-4" />
          </span>
        }
      >
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-base" noValidate>
          {formError && (
            <p role="alert" className="rounded-md bg-status-danger-bg px-md py-sm text-body-s-13 text-status-danger-fg">
              {formError}
            </p>
          )}
          <Field id="force-new-password" label={t('newPassword')} hint={t('newPasswordHint')} error={fieldErrors.password}>
            {(c) => (
              <Input
                {...c}
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <Field id="force-confirm-password" label={t('confirmPassword')} error={fieldErrors.password_confirmation}>
            {(c) => (
              <Input
                {...c}
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" isLoading={saving} className="w-full">
            {t('setOwnPasswordAction')}
          </Button>
        </form>
      </SectionCard>
    </div>
  );
}
