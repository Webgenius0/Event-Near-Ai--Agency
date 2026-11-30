'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { SectionCard } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/state-views';
import { toast } from '@/components/ui/toast';
import { isApiError } from '@/lib/api/errors';
import { useMe } from '@/lib/api/hooks';
import { queryKeys } from '@/lib/api/query-keys';
import { meRepository } from '@/lib/api/repositories/me.repository';
import type { NotificationPreferences } from '@/lib/api/repositories/me.repository';
import { applySession } from '@/lib/api/session';
import type { Schema, User } from '@/lib/api/types';
import { useAgencyMutation, useNotificationPreferences } from '../hooks';
import { SettingsLoading, TabPanel, ToggleRow } from './settings-parts';

type NotificationType = Schema<'NotificationType'>;

/** G-82 toggles that have a contract notification type (Document uploads / Daily summary email have none — Q-029). */
const NOTIFICATION_ROWS: {
  type: NotificationType;
  labelKey: 'notifyNewRequests' | 'notifyExpiring';
}[] = [
  { type: 'booking_requested', labelKey: 'notifyNewRequests' },
  { type: 'booking_expired', labelKey: 'notifyExpiring' },
];

/** A type without a saved row is on (in the app and by email). */
function isOn(prefs: NotificationPreferences, type: NotificationType): boolean {
  const row = prefs.types.find((r) => r.type === type);
  return row ? row.in_app || row.email : true;
}

/** G-82 Account settings: own name, work email, language, change password; notification toggles. */
export function AccountTab() {
  const me = useMe();
  return (
    <TabPanel tab="account">
      <div className="grid items-start gap-lg lg:grid-cols-2">
        {me.isPending ? <SettingsLoading /> : me.isError ? <ErrorState error={me.error} onRetry={() => void me.refetch()} /> : me.data ? <YourAccount user={me.data} /> : null}
        <NotificationsCard />
      </div>
    </TabPanel>
  );
}

function YourAccount({ user }: { user: User }) {
  const t = useTranslations('agency.settings');
  const common = useTranslations('common');
  const errors = useTranslations('errors');
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = React.useState(user.full_name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState<'name' | 'language' | null>(null);
  const [passwordOpen, setPasswordOpen] = React.useState(false);

  React.useEffect(() => setName(user.full_name), [user.full_name]);

  async function update(field: 'name' | 'language', body: Schema<'UpdateMeRequest'>) {
    setSaving(field);
    try {
      const updated = await meRepository.update(body);
      applySession(updated);
      queryClient.setQueryData(queryKeys.me, updated);
      toast(t('accountSaved'));
      if (field === 'language') router.refresh();
    } catch (error) {
      const message = isApiError(error) && error.code === 'VALIDATION_ERROR' ? (Object.values(error.fieldErrors)[0]?.[0] ?? t('saveFailed')) : errors('SERVER_ERROR');
      if (field === 'name') setNameError(message);
      else toast(message);
    } finally {
      setSaving(null);
    }
  }

  function saveName() {
    const next = name.trim();
    if (next === user.full_name) return;
    if (!next || next.length > 120) {
      setNameError(t('fullNameInvalid'));
      return;
    }
    setNameError(null);
    void update('name', { full_name: next });
  }

  return (
    <SectionCard title={t('yourAccount')} titleId="your-account-title">
      <Field id="account-name" label={t('fullName')} hint={t('fullNameHint')} error={nameError ?? undefined}>
        {(c) => (
          <Input
            {...c}
            invalid={c.invalid}
            autoComplete="name"
            value={name}
            aria-busy={saving === 'name' || undefined}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveName();
              }
            }}
          />
        )}
      </Field>
      <Field id="account-email" label={t('workEmail')}>
        {(c) => (
          <div className="relative">
            <Mail aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
            <Input {...c} type="email" value={user.email} readOnly className="pl-2xl text-secondary" />
          </div>
        )}
      </Field>
      <Field id="account-language" label={common('language')}>
        {(c) => (
          <Select
            {...c}
            value={user.language}
            disabled={saving === 'language'}
            onChange={(e) =>
              void update('language', {
                language: e.target.value as User['language'],
              })
            }
          >
            <option value="en">{common('languageEn')}</option>
            <option value="zh-Hans" lang="zh-Hans">
              {common('languageZh')}
            </option>
          </Select>
        )}
      </Field>
      <Button variant="secondary" className="self-start border-action-primary text-brand hover:bg-brand-subtle" onClick={() => setPasswordOpen(true)}>
        {t('changePassword')}
      </Button>
      <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </SectionCard>
  );
}

type PasswordField = 'current_password' | 'password' | 'password_confirmation';

function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('agency.settings');
  const errors = useTranslations('errors');
  const empty = {
    current_password: '',
    password: '',
    password_confirmation: '',
  };
  const [values, setValues] = React.useState(empty);
  const [fieldErrors, setFieldErrors] = React.useState<Partial<Record<PasswordField, string>>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const save = useAgencyMutation(
    (body: typeof empty) => meRepository.changePassword(body),
    () => t('passwordSaved'),
  );

  React.useEffect(() => {
    if (!open) {
      setValues(empty);
      setFieldErrors({});
      setFormError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the dialog closes
  }, [open]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Partial<Record<PasswordField, string>> = {};
    if (!values.current_password) local.current_password = t('currentPasswordRequired');
    if (values.password.length < 8 || !/\d/.test(values.password)) local.password = t('newPasswordInvalid');
    if (values.password_confirmation !== values.password) local.password_confirmation = t('passwordMismatch');
    setFieldErrors(local);
    setFormError(null);
    if (Object.keys(local).length) return;
    save.mutate(values, {
      onSuccess: () => onOpenChange(false),
      onError: (error) => {
        if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
          setFieldErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, v]) => [k, v[0]])) as Partial<Record<PasswordField, string>>);
          return;
        }
        setFormError(errors('SERVER_ERROR'));
      },
    });
  }

  const field = (key: PasswordField, label: string, autoComplete: string, hint?: string) => (
    <Field id={`pw-${key}`} label={label} hint={hint} error={fieldErrors[key]}>
      {(c) => (
        <Input {...c} invalid={c.invalid} type="password" autoComplete={autoComplete} value={values[key]} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} />
      )}
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('changePassword')}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-base">
        {field('current_password', t('currentPassword'), 'current-password')}
        {field('password', t('newPassword'), 'new-password', t('newPasswordHint'))}
        {field('password_confirmation', t('confirmPassword'), 'new-password')}
        {formError && (
          <p role="alert" className="text-body-m-14 text-status-danger-fg">
            {formError}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" isLoading={save.isPending}>
            {t('savePassword')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Each switch saves at once (PUT /me/notification-preferences), like the frame's lone toggles without a Save button. */
function NotificationsCard() {
  const t = useTranslations('agency.settings');
  const errors = useTranslations('errors');
  const prefs = useNotificationPreferences();
  const save = useAgencyMutation(
    (body: NotificationPreferences) => meRepository.updateNotificationPreferences(body),
    () => t('notificationsSaved'),
  );

  function toggle(current: NotificationPreferences, type: NotificationType, on: boolean) {
    const exists = current.types.some((r) => r.type === type);
    const types = exists ? current.types.map((r) => (r.type === type ? { ...r, in_app: on, email: on } : r)) : [...current.types, { type, in_app: on, push: false, email: on }];
    save.mutate({ ...current, types }, { onError: () => toast(errors('SERVER_ERROR')) });
  }

  return (
    <SectionCard title={t('notificationsCard')} titleId="notifications-card-title">
      {prefs.isPending ? (
        <SettingsLoading />
      ) : prefs.isError ? (
        <ErrorState error={prefs.error} onRetry={() => void prefs.refetch()} />
      ) : (
        <div aria-busy={save.isPending || undefined} className="flex flex-col gap-sm">
          {NOTIFICATION_ROWS.map((row) => (
            <ToggleRow key={row.type} id={`notify-${row.type}`} label={t(row.labelKey)} checked={isOn(prefs.data, row.type)} onChange={(on) => toggle(prefs.data, row.type, on)} />
          ))}
        </div>
      )}
    </SectionCard>
  );
}
