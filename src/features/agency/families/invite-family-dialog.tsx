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
import type { FamilyInvitation } from '@/lib/api/types';
import { useAgencyMutation } from '../hooks';

interface InviteFamilyForm {
  fullName: string;
  email: string;
  message: string;
}

const NAME_MAX = 120;
const MESSAGE_MAX = 500;

/**
 * ADR-018: families join EverNear only through their agency's invitation. Name + email (+ optional note), validated
 * here and by the API; on success a confirmation toast and the invitation shows as "Invitation pending".
 * Phase 1 demo: the mock API records the invitation, no email is sent (Phase 2).
 */
export function InviteFamilyDialog({ open, onOpenChange, onSent }: { open: boolean; onOpenChange: (open: boolean) => void; onSent?: (invitation: FamilyInvitation) => void }) {
  const t = useTranslations('agency.familyInvite');
  const v = useTranslations('validation');
  const errors = useTranslations('errors');
  const [formError, setFormError] = React.useState<string | null>(null);
  const form = useForm<InviteFamilyForm>({
    resolver: zodResolver(
      z.object({
        fullName: z.string().trim().min(1, t('nameRequired')).max(NAME_MAX, v('tooLong', { max: NAME_MAX })),
        email: z.string().trim().email(v('emailInvalid')),
        message: z.string().trim().max(MESSAGE_MAX, v('tooLong', { max: MESSAGE_MAX })),
      }),
    ),
    defaultValues: { fullName: '', email: '', message: '' },
  });
  const invite = useAgencyMutation((body: { full_name: string; email: string; message?: string }) => agencyRepository.inviteFamily(body));
  const messageLength = form.watch('message').length;

  function close(next: boolean) {
    if (!next) {
      form.reset();
      setFormError(null);
    }
    onOpenChange(next);
  }

  const submit = form.handleSubmit(async ({ fullName, email, message }) => {
    setFormError(null);
    try {
      const invitation = await invite.mutateAsync({ full_name: fullName.trim(), email: email.trim(), message: message.trim() || undefined });
      toast(t('sentToast', { name: invitation.full_name, email: invitation.email }));
      close(false);
      onSent?.(invitation);
    } catch (error) {
      if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
        for (const [field, messages] of Object.entries(error.fieldErrors)) {
          const name: keyof InviteFamilyForm = field === 'full_name' ? 'fullName' : (field as keyof InviteFamilyForm);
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
        <Field id="invite-family-name" label={t('fullName')} error={form.formState.errors.fullName?.message}>
          {(c) => <Input {...c} {...form.register('fullName')} autoComplete="off" autoFocus />}
        </Field>
        <Field id="invite-family-email" label={t('email')} error={form.formState.errors.email?.message}>
          {(c) => (
            <span className="relative">
              <Mail aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
              <Input {...c} {...form.register('email')} type="email" autoComplete="off" className="pl-3xl" />
            </span>
          )}
        </Field>
        <Field id="invite-family-message" label={t('message')} error={form.formState.errors.message?.message}>
          {(c) => <Textarea {...c} {...form.register('message')} maxLength={MESSAGE_MAX} placeholder={t('messagePlaceholder')} />}
        </Field>
        <p className="-mt-sm text-caption-12 text-secondary" aria-live="polite">
          {t('counter', { count: messageLength, max: MESSAGE_MAX })}
        </p>
        <p className="rounded-md bg-subtle p-md text-caption-12 text-secondary">{t('demoNote')}</p>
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
