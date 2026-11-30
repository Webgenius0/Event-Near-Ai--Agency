'use client';

import * as React from 'react';
import { FilePlus2, FileText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { CompanionDocument } from '@/lib/api/types';
import { formatDateET, formatMonthYearET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyMutation, useCompanionDocuments } from '../hooks';

/** Bounded per companion; one page of 100 covers every document an agency requests. */
const DOCUMENT_QUERY = { page: 1, perPage: 100 } as const;

/** Turns a document name into the contract's `type` key (`^[a-z][a-z0-9_]{1,59}$`). Types are TBD (README §8.10). */
export function documentTypeKey(label: string): string {
  const key = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  return /^[a-z]/.test(key) && key.length >= 2 ? key : `doc_${key || 'custom'}`.slice(0, 60);
}

/** G-14 documents requested by this agency · G-15 review: approve, or reject with a note the companion sees. */
export function DocumentsPanel({ companionId }: { companionId: string }) {
  const t = useTranslations('agency.documents');
  const documents = useCompanionDocuments(companionId, DOCUMENT_QUERY);
  const [reviewing, setReviewing] = React.useState<CompanionDocument | null>(null);
  const [requesting, setRequesting] = React.useState(false);

  if (documents.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-sm">
        <p className="sr-only" role="status">
          {t('loading')}
        </p>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (documents.isError) return <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />;

  const rows = documents.data.data;
  return (
    <SectionCard
      titleId="documents-title"
      title={t('title')}
      subtitle={t('privacy')}
      action={
        // Phase 1 feature kept (not in the G-14 frame, Q-024): ask the companion for another document.
        <Button variant="secondary" size="sm" onClick={() => setRequesting(true)}>
          <FilePlus2 aria-hidden className="h-4 w-4" />
          {t('request')}
        </Button>
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon={FileText} title={t('emptyTitle')} body={t('emptyBody')} action={{ label: t('request'), onClick: () => setRequesting(true) }} />
      ) : (
        <ul className="flex flex-col gap-sm" aria-labelledby="documents-title">
          {rows.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} onReview={() => setReviewing(doc)} />
          ))}
        </ul>
      )}
      <ReviewDialog doc={reviewing} onClose={() => setReviewing(null)} />
      <RequestDialog companionId={companionId} open={requesting} onOpenChange={setRequesting} />
    </SectionCard>
  );
}

function statusLine(doc: CompanionDocument, t: ReturnType<typeof useTranslations<'agency.documents'>>, locale: AppLocale): { text: string; danger?: boolean } {
  const day = (iso: string) => formatDateET(iso, locale);
  const expiry = doc.expires_at ? formatMonthYearET(`${doc.expires_at}T12:00:00Z`, locale) : null;
  if (doc.status === 'approved') return { text: [doc.reviewed_at ? t('approvedOn', { date: day(doc.reviewed_at) }) : t('approvedShort'), expiry && t('expiresOn', { date: expiry })].filter(Boolean).join(' · ') };
  if (doc.status === 'under_review') return { text: doc.submitted_at ? t('uploadedOn', { date: day(doc.submitted_at) }) : t('notUploaded') };
  if (doc.status === 'rejected') return { text: [doc.reviewed_at ? t('rejectedOn', { date: day(doc.reviewed_at) }) : t('rejectedShort'), doc.rejection_reason].filter(Boolean).join(' · '), danger: true };
  if (doc.status === 'expired') return { text: doc.expires_at ? t('expiredOn', { date: day(`${doc.expires_at}T12:00:00Z`) }) : t('expiredShort') };
  return { text: doc.required ? t('missingRequired') : t('notUploaded') };
}

/** G-14 row: file tile, name + status line, chip, Preview, and Reject / Approve while under review. */
function DocumentRow({ doc, onReview }: { doc: CompanionDocument; onReview: () => void }) {
  const t = useTranslations('agency.documents');
  const errors = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const [error, setError] = React.useState<string | null>(null);
  const approve = useAgencyMutation(() => agencyRepository.approveDocument(doc.id), () => t('approved', { name: doc.type_label }));
  const line = statusLine(doc, t, locale);

  return (
    <li className="flex flex-col gap-xs rounded-md border px-base py-md">
      <div className="flex flex-wrap items-center gap-md">
        <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-icon-default">
          <FileText className="h-4 w-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body-m-14 font-medium text-primary">{doc.type_label}</span>
          <span className={cn('text-caption-12', line.danger ? 'text-danger' : 'text-secondary')}>{line.text}</span>
        </span>
        <StatusChip enumName="DocumentStatus" value={doc.status} withIcon />
        {doc.file && (
          <Button variant="ghost" size="sm" className="text-brand" aria-label={t('previewFor', { name: doc.type_label })} onClick={onReview}>
            {t('preview')}
          </Button>
        )}
        {doc.status === 'under_review' && (
          <>
            <Button variant="secondary" size="sm" className="border-brand text-brand" aria-label={t('rejectFor', { name: doc.type_label })} onClick={onReview}>
              {t('reject')}
            </Button>
            <Button
              size="sm"
              isLoading={approve.isPending}
              aria-label={t('approveFor', { name: doc.type_label })}
              onClick={() => {
                setError(null);
                approve.mutate(undefined, { onError: (e) => setError(isApiError(e) && e.code === 'CONFLICT' ? t('changedMeanwhile') : errors('SERVER_ERROR')) });
              }}
            >
              {t('approve')}
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

/** G-15 review: the file (short-lived signed URL), a note for the companion (required to reject), Reject / Approve. */
function ReviewDialog({ doc, onClose }: { doc: CompanionDocument | null; onClose: () => void }) {
  const t = useTranslations('agency.documents');
  const errors = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const reject = useAgencyMutation((args: { id: string; reason: string }) => agencyRepository.rejectDocument(args.id, args.reason), (d) => t('rejected', { name: d.type_label }));
  const approve = useAgencyMutation((id: string) => agencyRepository.approveDocument(id), (d) => t('approved', { name: d.type_label }));
  const reviewable = doc?.status === 'under_review';

  function close() {
    setNote('');
    setError(null);
    onClose();
  }
  const fail = (err: unknown) => setError(isApiError(err) ? (err.fieldErrors.reason?.[0] ?? (err.code === 'CONFLICT' ? t('changedMeanwhile') : errors('SERVER_ERROR'))) : errors('SERVER_ERROR'));
  const file = doc?.file ?? null;
  const meta = doc && file ? t('fileMeta', { name: doc.companion.display_name, date: doc.submitted_at ? formatDateET(doc.submitted_at, locale) : '—', type: (file.mime.split('/')[1] ?? file.mime).toUpperCase(), size: formatSize(file.size_bytes) }) : undefined;

  return (
    <Dialog open={doc !== null} onOpenChange={(open) => !open && close()} title={doc?.type_label ?? ''} description={meta} className="max-w-2xl">
      <div className="flex flex-col gap-base">
        <div className="flex min-h-56 items-center justify-center overflow-hidden rounded-md border bg-muted">
          {file && file.mime.startsWith('image/') ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not a static asset.
            <img src={file.url} alt={t('previewAlt', { name: doc?.type_label ?? '' })} className="max-h-96 w-full object-contain" />
          ) : file ? (
            <a href={file.url} target="_blank" rel="noopener noreferrer" className={cn('flex flex-col items-center gap-sm rounded-md p-base text-body-s-13 text-brand hover:underline', focusRing)}>
              <FileText aria-hidden className="h-8 w-8 text-icon-default" />
              {t('openFile')}
            </a>
          ) : (
            <p className="text-body-s-13 text-secondary">{t('notUploaded')}</p>
          )}
        </div>
        {reviewable && (
          <>
            <Field id="review-note" label={t('noteLabel')} hint={t('counter', { count: note.length, max: 500 })} error={error ?? undefined}>
              {(c) => <Textarea {...c} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />}
            </Field>
            <div className="-mx-xl -mb-xl flex flex-wrap justify-end gap-sm border-t px-xl py-base">
              <Button
                variant="secondary"
                className="border-brand text-brand"
                isLoading={reject.isPending}
                onClick={() => {
                  if (!doc) return;
                  if (!note.trim()) return setError(t('reasonRequired'));
                  setError(null);
                  reject.mutate({ id: doc.id, reason: note.trim() }, { onSuccess: close, onError: fail });
                }}
              >
                {t('reject')}
              </Button>
              <Button
                isLoading={approve.isPending}
                onClick={() => {
                  if (!doc) return;
                  setError(null);
                  approve.mutate(doc.id, { onSuccess: close, onError: fail });
                }}
              >
                {t('approveDocument')}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function formatSize(bytes: number): string {
  return bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function RequestDialog({ companionId, open, onOpenChange }: { companionId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('agency.documents');
  const errors = useTranslations('errors');
  const [label, setLabel] = React.useState('');
  const [required, setRequired] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const request = useAgencyMutation(
    (body: { type: string; type_label: string; required: boolean }) => agencyRepository.requestDocument(companionId, body),
    (d) => t('requested', { name: d.type_label }),
  );

  function close(next: boolean) {
    if (!next) {
      setLabel('');
      setRequired(true);
      setError(null);
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={close} title={t('requestTitle')} description={t('requestBody')}>
      <form
        noValidate
        className="flex flex-col gap-base"
        onSubmit={(e) => {
          e.preventDefault();
          const name = label.trim();
          if (!name) return setError(t('nameRequired'));
          if (name.length > 120) return setError(t('nameTooLong'));
          setError(null);
          request.mutate(
            { type: documentTypeKey(name), type_label: name, required },
            { onSuccess: () => close(false), onError: (err) => setError(isApiError(err) ? (err.fieldErrors.type_label?.[0] ?? err.fieldErrors.type?.[0] ?? errors('SERVER_ERROR')) : errors('SERVER_ERROR')) },
          );
        }}
      >
        <Field id="document-name" label={t('documentName')} hint={t('documentNameHint')} error={error ?? undefined}>
          {(c) => <Input {...c} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} autoFocus />}
        </Field>
        <label className="flex min-h-11 items-center gap-sm">
          <input type="checkbox" className="h-5 w-5 accent-action-primary" checked={required} onChange={(e) => setRequired(e.target.checked)} />
          {t('requiredLabel')}
        </label>
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={() => close(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" isLoading={request.isPending}>
            {t('requestConfirm')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
