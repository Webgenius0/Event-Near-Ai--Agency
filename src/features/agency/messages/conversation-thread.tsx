'use client';

import * as React from 'react';
import { ArrowLeft, ImageOff, Lock, Paperclip, Send, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { PersonAvatar } from '@/components/dashboard';
import { Button, buttonClasses } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyBookingPath, routes } from '@/config/routes';
import { newIdempotencyKey } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { useAppConfig } from '@/lib/api/hooks';
import type { Conversation, ImageAttachment, Message } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { etDateOf, formatDateTimeET, formatDayET, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { prepareChatImage } from '@/lib/images';
import type { ImageRejection, PreparedImage } from '@/lib/images';
import { MESSAGE_MAX_LENGTH, isConversationClosed } from '@/lib/messaging';
import { cn } from '@/lib/utils';
import { companionOf, familyOf } from './conversation-list';
import { useAttachmentUrl, useConversation, useMarkRead, useMessages, useSendMessage, useSendTyping, useTyping } from './hooks';

const ACCEPT = 'image/jpeg,image/png,image/heic,image/heif,image/webp';
const DEFAULT_LIMITS = { max_mb: 10, max_px: 4096, max_count: 10, allowed_mime: ['image/jpeg', 'image/png', 'image/heic', 'image/webp'] };

type Item = { kind: 'day'; day: string; at: string } | { kind: 'joined'; name: string; at: string } | { kind: 'message'; message: Message };

/**
 * G-58–G-60 booking chat thread inside the right pane: clean header with avatar, booking meta,
 * StatusChip + View booking; chronological bubbles; pill composer bar with attachment + send.
 */
export function ConversationThread({ conversationId }: { conversationId: string }) {
  const t = useTranslations('agency.messages');
  const router = useRouter();
  const conversation = useConversation(conversationId);

  if (conversation.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base p-lg">
        <p className="sr-only" role="status">
          {t('loadingThread')}
        </p>
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  if (conversation.isError) {
    return isNotFound(conversation.error) ? (
      <div className="p-lg">
        <NotFoundState backLabel={t('backToList')} onBack={() => router.push(routes.agencyMessages)} />
      </div>
    ) : (
      <div className="p-lg">
        <ErrorState error={conversation.error} onRetry={() => void conversation.refetch()} />
      </div>
    );
  }
  return <Thread conversation={conversation.data} />;
}

function Thread({ conversation }: { conversation: Conversation }) {
  const t = useTranslations('agency.messages');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const messages = useMessages(conversation.id);
  const markRead = useMarkRead(conversation.id);
  const family = familyOf(conversation);
  const companion = companionOf(conversation);
  const closed = isConversationClosed(conversation.booking_status);
  const newestId = messages.data?.pages[0]?.data[0]?.id;

  const { mutate: read } = markRead;
  React.useEffect(() => {
    if (messages.isSuccess) read();
  }, [newestId, messages.isSuccess, read]);

  const ordered = React.useMemo(() => (messages.data?.pages ?? []).flatMap((p) => p.data).reverse(), [messages.data]);
  const items = React.useMemo(() => {
    const out: Item[] = [];
    const joinedAt = companion ? Date.parse(companion.joined_at) : null;
    let joinedShown = false;
    let lastDay = '';
    for (const m of ordered) {
      if (companion && joinedAt !== null && !joinedShown && Date.parse(m.created_at) >= joinedAt) {
        out.push({ kind: 'joined', name: companion.display_name, at: companion.joined_at });
        joinedShown = true;
      }
      const day = etDateOf(new Date(m.created_at));
      if (day !== lastDay) {
        out.push({ kind: 'day', day, at: m.created_at });
        lastDay = day;
      }
      out.push({ kind: 'message', message: m });
    }
    if (companion && !joinedShown) out.push({ kind: 'joined', name: companion.display_name, at: companion.joined_at });
    return out;
  }, [ordered, companion]);

  // Others typing: when someone stops (usually because they sent), fetch their message at once.
  const typing = useTyping(conversation.id);
  const typers = React.useMemo(() => typing.data?.typing ?? [], [typing.data]);
  const typerKey = typers.map((p) => p.user_id).join(',');
  const previousTypers = React.useRef<string[]>([]);
  const { refetch: refetchMessages } = messages;
  React.useEffect(() => {
    const now = typerKey ? typerKey.split(',') : [];
    if (previousTypers.current.some((id) => !now.includes(id))) void refetchMessages();
    previousTypers.current = now;
  }, [typerKey, refetchMessages]);

  const bottom = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' });
  }, [newestId, typerKey]);

  const headerName = family?.display_name ?? conversation.booking_reference;

  return (
    <section aria-labelledby="thread-heading" className="flex min-w-0 flex-1 flex-col bg-card">
      <header className="flex flex-wrap items-center justify-between gap-base border-b px-lg py-base">
        <div className="flex min-w-0 items-center gap-md">
          <Link href={routes.agencyMessages} aria-label={t('backToList')} className={cn('inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-subtle lg:hidden', focusRing)}>
            <ArrowLeft aria-hidden className="h-4 w-4" />
          </Link>
          <PersonAvatar name={headerName} url={null} className="h-10 w-10 shrink-0" />
          <div className="flex min-w-0 flex-col">
            <h1 id="thread-heading" className="truncate text-heading-h4-16 font-semibold text-primary">
              {t('threadTitle', { family: family?.display_name ?? '', reference: conversation.booking_reference })}
            </h1>
            <p className="truncate text-caption-12 text-secondary">
              {companion
                ? t('threadMetaWithCompanion', {
                    reference: conversation.booking_reference,
                    day: formatDayET(conversation.updated_at, locale),
                    companion: t('withCompanion', { name: companion.display_name }),
                  })
                : t('threadMeta', {
                    reference: conversation.booking_reference,
                    day: formatDayET(conversation.updated_at, locale),
                  })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-sm">
          <StatusChip enumName="BookingStatus" value={conversation.booking_status} withIcon />
          <Link href={agencyBookingPath(conversation.booking_id)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            {t('viewBooking')}
          </Link>
        </div>
      </header>

      <div
        className="flex max-h-[60vh] min-h-[22rem] flex-1 flex-col gap-base overflow-y-auto px-lg py-lg"
        aria-label={t('messagesLabel')}
        role="log"
        aria-live="polite"
      >
        {messages.isPending ? (
          <div aria-busy className="flex flex-col gap-sm">
            <p className="sr-only" role="status">
              {t('loadingMessages')}
            </p>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className={cn('h-14 w-2/3 rounded-2xl', i % 2 && 'self-end')} />
            ))}
          </div>
        ) : messages.isError ? (
          <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
        ) : ordered.length === 0 ? (
          <p className="m-auto max-w-sm text-center text-body-s-13 text-secondary">{t('threadEmpty')}</p>
        ) : (
          <>
            {messages.hasNextPage && (
              <Button variant="ghost" size="sm" className="self-center" isLoading={messages.isFetchingNextPage} onClick={() => void messages.fetchNextPage()}>
                {t('loadEarlier')}
              </Button>
            )}
            <ol className="flex flex-col gap-base">
              {items.map((item) =>
                item.kind === 'day' ? (
                  <li key={`day-${item.day}`} className="self-center rounded-full bg-subtle px-md py-2xs text-caption-12 text-secondary">
                    {formatDayET(item.at, locale)}
                  </li>
                ) : item.kind === 'joined' ? (
                  <li key={`joined-${item.at}`} className="self-center rounded-full bg-subtle px-base py-xs text-caption-12 text-secondary">
                    {t('joined', { name: item.name, time: formatDateTimeET(item.at, locale) })}
                  </li>
                ) : (
                  <MessageBubble key={item.message.id} message={item.message} />
                ),
              )}
            </ol>
          </>
        )}
        {typers.map((p) => (
          <TypingBubble key={p.user_id} name={p.display_name} role={p.role} />
        ))}
        <div ref={bottom} />
      </div>

      {closed ? (
        <p className="flex items-center gap-sm border-t px-lg py-base text-body-s-13 text-secondary">
          <Lock aria-hidden className="h-4 w-4 shrink-0" />
          {t('closedNotice', { status: status(`BookingStatus.${conversation.booking_status}`) })}
        </p>
      ) : (
        <Composer conversationId={conversation.id} />
      )}
    </section>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const t = useTranslations('agency.messages');
  const locale = useLocale() as AppLocale;
  const mine = message.sender.role === 'agency_admin';

  return (
    <li className={cn('flex max-w-[80%] flex-col gap-2xs md:max-w-[65%]', mine ? 'self-end items-end' : 'self-start items-start')}>
      {!mine && (
        <span className="text-caption-12 text-secondary">
          {message.sender.display_name} · {t(`role.${message.sender.role as 'family' | 'agency_admin' | 'companion'}`)}
        </span>
      )}
      <div
        className={cn(
          'flex flex-col gap-sm rounded-2xl px-base py-md text-body-m-14',
          mine ? 'bg-action-primary text-on-brand' : 'bg-subtle text-primary',
        )}
      >
        {message.body && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
        {message.attachments.length > 0 && (
          <ul className="grid grid-cols-2 gap-xs">
            {message.attachments.map((a, i) => (
              <li key={a.id}>
                <ChatImage attachment={a} alt={t('photoAlt', { name: message.sender.display_name, index: i + 1 })} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <span className="text-caption-12 text-secondary">
        {formatTimeET(message.created_at, locale)}
        {mine ? ` · ${t('readReceipt')}` : ''}
      </span>
    </li>
  );
}

/** "…" from someone who is typing: name · role above three bouncing dots (still with reduced motion). */
function TypingBubble({ name, role }: { name: string; role: string }) {
  const t = useTranslations('agency.messages');
  return (
    <div className="flex flex-col items-start gap-2xs self-start">
      <span className="sr-only">{t('typing', { name })}</span>
      <span aria-hidden className="text-caption-12 text-secondary">
        {name} · {t(`role.${role as 'family' | 'agency_admin' | 'companion'}`)}
      </span>
      <span aria-hidden className="flex items-center gap-[5px] rounded-2xl bg-subtle px-base py-md">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="h-[7px] w-[7px] rounded-full bg-current text-tertiary motion-safe:animate-bounce" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
    </div>
  );
}

function ChatImage({ attachment, alt }: { attachment: ImageAttachment; alt: string }) {
  const t = useTranslations('agency.messages');
  const expired = Date.parse(attachment.url_expires_at) <= clientNow();
  const fresh = useAttachmentUrl(attachment.id, expired);
  const [broken, setBroken] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const url = expired ? fresh.data?.url : attachment.url;

  if (expired && fresh.isPending) return <Skeleton className="aspect-square w-32 rounded-md" />;
  if (broken || !url || fresh.isError) {
    return (
      <span role="img" aria-label={alt} className="flex aspect-square w-32 flex-col items-center justify-center gap-xs rounded-md bg-subtle p-sm text-center text-xs text-secondary">
        <ImageOff aria-hidden className="h-5 w-5" />
        {t('photoUnavailable')}
      </span>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('openPhoto', { alt })} className={cn('block overflow-hidden rounded-md', focusRing)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URLs can't go through next/image */}
        <img src={url} alt={alt} width={attachment.width} height={attachment.height} className="aspect-square w-32 object-cover" onError={() => setBroken(true)} />
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={alt} className="max-w-3xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- see above */}
        <img src={url} alt={alt} className="max-h-[70vh] w-full object-contain" onError={() => setBroken(true)} />
      </Dialog>
    </>
  );
}

interface Draft {
  image: PreparedImage;
  preview: string | null;
}

function Composer({ conversationId }: { conversationId: string }) {
  const t = useTranslations('agency.messages');
  const errors = useTranslations('errors');
  const config = useAppConfig();
  const limits = config.data?.chat_image ?? DEFAULT_LIMITS;
  const send = useSendMessage(conversationId);
  const pingTyping = useSendTyping(conversationId);
  const [body, setBody] = React.useState('');
  const [images, setImages] = React.useState<Draft[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [checking, setChecking] = React.useState(false);
  const clientId = React.useRef<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const rejection = (reason: ImageRejection) =>
    reason === 'size'
      ? t('imageTooLarge', { max: limits.max_mb })
      : reason === 'pixels'
        ? t('imageTooManyPixels', { max: limits.max_px })
        : reason === 'count'
          ? t('imageTooMany', { max: limits.max_count })
          : reason === 'heic_unsupported'
            ? t('heicUnsupported')
            : t('imageRule');

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setChecking(true);
    setError(null);
    const next = [...images];
    let problem: string | null = null;
    for (const file of Array.from(files)) {
      const result = await prepareChatImage(file, limits, next.length);
      if (!result.ok) {
        problem ??= rejection(result.reason);
        continue;
      }
      next.push({ image: result.image, preview: typeof URL.createObjectURL === 'function' ? URL.createObjectURL(result.image.file) : null });
    }
    setImages(next);
    setError(problem);
    setChecking(false);
    if (fileInput.current) fileInput.current.value = '';
  }

  function removeImage(index: number) {
    const removed = images[index];
    if (removed?.preview && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(removed.preview);
    setImages(images.filter((_, i) => i !== index));
  }

  function submit() {
    if (!body.trim() && images.length === 0) return setError(t('emptyMessage'));
    if (body.length > MESSAGE_MAX_LENGTH) return setError(t('tooLong', { max: MESSAGE_MAX_LENGTH }));
    setError(null);
    clientId.current ??= newIdempotencyKey();
    send.mutate(
      { body, images: images.map((d) => d.image.file), clientMessageId: clientId.current },
      {
        onSuccess: () => {
          clientId.current = null;
          for (const d of images) if (d.preview && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(d.preview);
          setBody('');
          setImages([]);
        },
        onError: (err) => {
          const retryable = isApiError(err) && (err.code === 'NETWORK_ERROR' || err.status >= 500);
          if (!retryable) clientId.current = null;
          if (!isApiError(err)) return setError(errors('SERVER_ERROR'));
          if (err.code === 'CONFLICT') return setError(t('closedOnSend'));
          const field = err.fieldErrors.images?.[0] ?? err.fieldErrors.body?.[0];
          setError(field ?? (err.code === 'NETWORK_ERROR' ? errors('NETWORK_ERROR') : errors('SERVER_ERROR')));
        },
      },
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-sm border-t bg-card px-lg py-md"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-sm" aria-label={t('selectedPhotos')}>
          {images.map((d, i) => (
            <li key={`${d.image.file.name}-${i}`} className="relative">
              {d.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview (object URL)
                <img src={d.preview} alt={d.image.file.name} className="h-16 w-16 rounded-md object-cover" />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-md bg-subtle p-xs text-center text-xs">{d.image.file.name}</span>
              )}
              <button
                type="button"
                onClick={() => removeImage(i)}
                aria-label={t('removePhoto', { name: d.image.file.name })}
                className={cn('absolute -right-sm -top-sm flex h-11 w-11 items-center justify-center rounded-full', focusRing)}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-on-brand">
                  <X aria-hidden className="h-4 w-4" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="text-body-s-13 text-danger">
          {error}
        </p>
      )}

      <div className="flex items-center gap-sm">
        <input
          ref={fileInput}
          id="chat-photos"
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          onChange={(e) => void addFiles(e.target.files)}
          aria-label={t('addPhotos')}
        />
        <button
          type="button"
          aria-label={t('attachPhotoButton')}
          disabled={checking}
          onClick={() => fileInput.current?.click()}
          className={cn('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-subtle hover:text-primary', focusRing)}
        >
          <Paperclip aria-hidden className="h-5 w-5" />
        </button>

        <input
          id="chat-message"
          type="text"
          aria-label={t('composerLabel')}
          value={body}
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(e) => {
            setBody(e.target.value);
            if (e.target.value.trim()) pingTyping();
          }}
          aria-invalid={error ? true : undefined}
          placeholder={t('composerPlaceholderShort')}
          className={cn(
            'min-h-11 flex-1 rounded-full bg-subtle px-lg text-body-m-14 text-primary placeholder:text-secondary',
            focusRing,
          )}
        />

        <button
          type="submit"
          aria-label={t('send')}
          disabled={send.isPending}
          className={cn('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-subtle hover:text-brand disabled:opacity-50', focusRing)}
        >
          <Send aria-hidden className="h-5 w-5" />
        </button>
      </div>
    </form>
  );
}
