'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { Invitation } from '@/lib/api/types';
import { useAgencyMutation } from '../hooks';

interface InviteForm {
  firstName: string;
  lastName: string;
  email: string;
  message: string;
}

const MESSAGE_MAX = 500;

/**
 * G-09 Invite a companion → G-10: the dialog closes, a toast says "Invitation sent to …" and the page shows the
 * pending invitations. A companion who already has an EverNear account gets it in the app (C-59); the answer never
 * says whether they work with another agency. First + last name are sent as `full_name` (InvitationCreateRequest).
 */
export function InviteDialog({ open, onOpenChange, onSent }: { open: boolean; onOpenChange: (open: boolean) => void; onSent?: (invitation: Invitation) => void }) {
  const t = useTranslations('agency.invite');
  const v = useTranslations('validation');
  const errors = useTranslations('errors');
  const [formError, setFormError] = React.useState<string | null>(null);
  const form = useForm<InviteForm>({
    resolver: zodResolver(
      z
        .object({
          firstName: z.string().trim().max(120, v('tooLong', { max: 120 })),
          lastName: z.string().trim().max(120, v('tooLong', { max: 120 })),
          email: z.string().trim().email(v('emailInvalid')),
          message: z.string().trim().max(MESSAGE_MAX, v('tooLong', { max: MESSAGE_MAX })),
        })
        .refine((f) => `${f.firstName} ${f.lastName}`.trim().length <= 120, { path: ['lastName'], message: v('tooLong', { max: 120 }) }),
    ),
    defaultValues: { firstName: '', lastName: '', email: '', message: '' },
  });
  const invite = useAgencyMutation((body: { email: string; full_name?: string; message?: string }) => agencyRepository.invite(body));
  const messageLength = form.watch('message').length;

  function close(next: boolean) {
    if (!next) {
      form.reset();
      setFormError(null);
    }
    onOpenChange(next);
  }

  const submit = form.handleSubmit(async ({ firstName, lastName, email, message }) => {
    setFormError(null);
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
    try {
      const invitation = await invite.mutateAsync({ email: email.trim(), full_name: fullName || undefined, message: message.trim() || undefined });
      toast(invitation.existing_account ? t('sentExisting', { email: invitation.email }) : t('sentToast', { email: invitation.email }));
      close(false);
      onSent?.(invitation);
    } catch (error) {
      if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
        for (const [field, messages] of Object.entries(error.fieldErrors)) {
          const name: keyof InviteForm = field === 'full_name' ? 'lastName' : (field as keyof InviteForm);
          form.setError(name, { message: messages[0] ?? '' });
        }
      } else if (isApiError(error) && error.code === 'CONFLICT') {
        setFormError(t('conflict'));
      } else {
        setFormError(errors('SERVER_ERROR'));
      }
    }
  });

  return (
    <Dialog open={open} onOpenChange={close} title={t('title')} description={t('description')} className="max-w-xl">
      <form onSubmit={submit} noValidate className="flex flex-col gap-base">
        {formError && (
          <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">
            {formError}
          </p>
        )}
        <div className="grid gap-base sm:grid-cols-2">
          <Field id="invite-first" label={t('firstName')} error={form.formState.errors.firstName?.message}>
            {(c) => <Input {...c} {...form.register('firstName')} autoComplete="off" autoFocus />}
          </Field>
          <Field id="invite-last" label={t('lastName')} error={form.formState.errors.lastName?.message}>
            {(c) => <Input {...c} {...form.register('lastName')} autoComplete="off" />}
          </Field>
        </div>
        <Field id="invite-email" label={t('email')} error={form.formState.errors.email?.message}>
          {(c) => (
            <span className="relative">
              <Mail aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
              <Input {...c} {...form.register('email')} type="email" autoComplete="off" className="pl-3xl" />
            </span>
          )}
        </Field>
        <Field id="invite-message" label={t('message')} error={form.formState.errors.message?.message}>
          {(c) => <Textarea {...c} {...form.register('message')} maxLength={MESSAGE_MAX} placeholder={t('messagePlaceholder')} />}
        </Field>
        <p className="-mt-sm text-caption-12 text-secondary" aria-live="polite">
          {t('counter', { count: messageLength, max: MESSAGE_MAX })}
        </p>
        <p className="text-caption-12 text-secondary">{t('expiryNote')}</p>
        <div className="-mx-xl -mb-xl flex flex-wrap justify-end gap-sm border-t px-xl py-base">
          <Button variant="secondary" className="border-brand text-brand" onClick={() => close(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" isLoading={form.formState.isSubmitting}>
            {t('send')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
