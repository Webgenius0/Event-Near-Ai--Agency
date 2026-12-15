/**
 * Booking chats (TASK-019, G-57–G-61; shared surface `/conversations*`, `/attachments/*`).
 * ISO-P: only participants — agency_admin through `conversation.agency.id = session agency`, family and
 * companion through the participant list. Anything else → 404 (never "forbidden"). Super Admin has no
 * chat access in V1 (the engine already answers 403 from x-roles; attachments → 404 for chat images).
 *
 * Unread counts are per viewer, from the read markers. Images only: the type is read from the file
 * content, limits come from app-config `chat_image` (REQ-F-009.3–4).
 */
import type { Schema } from '@/lib/api/types';
import { checkImage, sniffImage } from '@/lib/images';
import type { ImageRejection } from '@/lib/images';
import { MESSAGE_MAX_LENGTH, isConversationClosed } from '@/lib/messaging';
import { getDb, now, nowIso } from '../db';
import { fail, handle, noContent, notFound, ok, paginate, parseList, validation } from '../engine';
import type { MockContext } from '../engine';
import { zhOrEn } from '../messages';

type Conversation = Schema<'Conversation'>;
type Message = Schema<'Message'>;
type Booking = Schema<'Booking'>;

/** Mock signed-URL lifetime; the real one is server-side config. */
const SIGNED_URL_MINUTES = 15;

function canSee(ctx: MockContext, c: Conversation): boolean {
  const user = ctx.user!;
  if (user.role === 'agency_admin') return c.agency.id === (user.agency?.id ?? '');
  if (user.role === 'family' || user.role === 'companion') return c.participants.some((p) => p.user_id === user.id);
  return false;
}

const messagesOf = (conversationId: string): Message[] => (getDb().messages[conversationId] ??= []);

/** Messages from other people after the viewer's read marker. */
function unreadFor(c: Conversation, userId: string): number {
  const marker = getDb().readMarkers[c.id]?.[userId];
  const since = marker ? Date.parse(marker) : Number.NEGATIVE_INFINITY;
  return messagesOf(c.id).filter((m) => m.sender.user_id !== userId && Date.parse(m.created_at) > since).length;
}

function view(c: Conversation, userId: string): Conversation {
  const messages = messagesOf(c.id);
  return { ...structuredClone(c), last_message: structuredClone(messages.at(-1) ?? c.last_message), unread_count: unreadFor(c, userId) };
}

function visible(ctx: MockContext): Conversation | undefined {
  const c = getDb().conversations.find((row) => row.id === ctx.params.conversation_id);
  return c && canSee(ctx, c) ? c : undefined;
}

function list(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const userId = ctx.user!.id;
  const search = params.filter.search?.trim().toLowerCase();
  const rows = getDb()
    .conversations.filter((c) => {
      if (!canSee(ctx, c)) return false;
      if (params.filter.agency_id && c.agency.id !== params.filter.agency_id) return false;
      if (params.filter.family_id && !c.participants.some((p) => p.role === 'family' && p.user_id === params.filter.family_id)) return false;
      if (search && ![c.booking_reference, ...c.participants.map((p) => p.display_name)].join(' ').toLowerCase().includes(search)) return false;
      return true;
    })
    .map((c) => view(c, userId))
    .filter((c) => params.filter.unread !== 'true' || c.unread_count > 0)
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at) || b.id.localeCompare(a.id));
  const page = paginate(rows, params);
  return ok(page.data, { meta: page.meta });
}

function get(ctx: MockContext): Response {
  const c = visible(ctx);
  return c ? ok(view(c, ctx.user!.id)) : notFound(ctx.request);
}

function listMessages(ctx: MockContext): Response {
  const c = visible(ctx);
  if (!c) return notFound(ctx.request);
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const newestFirst = [...messagesOf(c.id)].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
  const page = paginate(newestFirst, params);
  return ok(page.data, { meta: page.meta });
}

function imageError(ctx: MockContext, reason: ImageRejection, limits: Schema<'AppConfig'>['chat_image']): Response {
  const copy: Record<ImageRejection, [string, string]> = {
    type: ['只能发送照片（JPEG、PNG、HEIC）。', 'Only photos can be sent (JPEG, PNG, HEIC).'],
    heic_unsupported: ['只能发送照片（JPEG、PNG、HEIC）。', 'Only photos can be sent (JPEG, PNG, HEIC).'],
    size: [`每张照片不能超过 ${limits.max_mb} MB。`, `Each photo can be up to ${limits.max_mb} MB.`],
    pixels: [`照片最长边不能超过 ${limits.max_px} 像素。`, `Photos can be up to ${limits.max_px} px on the longest side.`],
    count: [`每条消息最多 ${limits.max_count} 张照片。`, `You can send up to ${limits.max_count} photos in one message.`],
  };
  const [zh, en] = copy[reason];
  return validation(ctx.request, { images: [zhOrEn(ctx.lang, zh, en)] });
}

function nextMessageId(): string {
  const all = Object.values(getDb().messages).flat();
  return String(all.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0) + 1);
}

function signedUrl(file: File | null, attachmentId: string): string {
  // In the browser the sent photo is shown from memory; elsewhere (tests) a mock URL stands in.
  if (file && typeof URL.createObjectURL === 'function') return URL.createObjectURL(file);
  return `https://media.mock.invalid/chat/${attachmentId}.jpg`;
}

async function send(ctx: MockContext): Promise<Response> {
  const c = visible(ctx);
  if (!c) return notFound(ctx.request);
  const form = await ctx.request.formData().catch(() => null);
  if (!form) return validation(ctx.request, { body: [zhOrEn(ctx.lang, '请输入消息或添加照片。', 'Write a message or add a photo.')] });
  const user = ctx.user!;
  const clientId = typeof form.get('client_message_id') === 'string' ? (form.get('client_message_id') as string) : null;
  const messages = messagesOf(c.id);
  // A retry with the same client_message_id returns the message that was already created.
  const replay = clientId ? messages.find((m) => m.client_message_id === clientId && m.sender.user_id === user.id) : undefined;
  if (replay) return ok(replay, { status: 201 });
  if (isConversationClosed(c.booking_status)) return fail(ctx.request, 409, 'CONFLICT');

  const body = typeof form.get('body') === 'string' ? (form.get('body') as string).trim() : '';
  // Same as the API: `images[]` parts (the web client) or repeated `images` parts.
  const parts = [...form.getAll('images[]'), ...form.getAll('images')];
  const files = parts.filter((v): v is File => typeof v !== 'string');
  if (parts.some((v) => typeof v === 'string')) return imageError(ctx, 'type', getDb().appConfig.chat_image);
  if (!body && files.length === 0) return validation(ctx.request, { body: [zhOrEn(ctx.lang, '请输入消息或添加照片。', 'Write a message or add a photo.')] });
  if (body.length > MESSAGE_MAX_LENGTH) return validation(ctx.request, { body: [zhOrEn(ctx.lang, '消息不能超过 2000 个字符。', 'Use 2,000 characters or fewer.')] });

  const limits = getDb().appConfig.chat_image;
  if (files.length > limits.max_count) return imageError(ctx, 'count', limits);
  const attachments: Schema<'ImageAttachment'>[] = [];
  let nextAttachment = Object.values(getDb().messages)
    .flat()
    .flatMap((m) => m.attachments)
    .reduce((max, a) => Math.max(max, Number(a.id) || 0), 0);
  for (const file of files) {
    const sniffed = sniffImage(new Uint8Array(await file.arrayBuffer()));
    const problem = checkImage(sniffed, file.size, limits);
    if (problem || !sniffed) return imageError(ctx, problem ?? 'type', limits);
    nextAttachment += 1;
    const id = String(nextAttachment);
    attachments.push({
      id,
      // HEIC is converted to JPEG before it is stored (REQ-F-009.4).
      mime: sniffed.mime === 'image/heic' ? 'image/jpeg' : sniffed.mime,
      size_bytes: file.size,
      width: sniffed.width ?? 1,
      height: sniffed.height ?? 1,
      url: signedUrl(file, id),
      url_expires_at: new Date(now().getTime() + SIGNED_URL_MINUTES * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
  }

  const message: Message = {
    id: nextMessageId(),
    conversation_id: c.id,
    client_message_id: clientId,
    sender: { user_id: user.id, role: user.role, display_name: user.full_name },
    body: body || null,
    attachments,
    created_at: nowIso(),
  };
  messages.push(message);
  c.last_message = message;
  c.updated_at = message.created_at;
  (getDb().readMarkers[c.id] ??= {})[user.id] = message.created_at;
  return ok(message, { status: 201 });
}

function markRead(ctx: MockContext): Response {
  const c = visible(ctx);
  if (!c) return notFound(ctx.request);
  const latest = messagesOf(c.id).at(-1)?.created_at;
  const stamp = latest && Date.parse(latest) > now().getTime() ? latest : nowIso();
  (getDb().readMarkers[c.id] ??= {})[ctx.user!.id] = stamp;
  return noContent();
}

/** Mock participants never type: the list is always empty (the live server keeps short-lived signals). */
function typing(ctx: MockContext): Response {
  if (!visible(ctx)) return notFound(ctx.request);
  return ok({ typing: [] });
}

function sendTyping(ctx: MockContext): Response {
  if (!visible(ctx)) return notFound(ctx.request);
  return noContent();
}

function attachment(ctx: MockContext): Response {
  for (const c of getDb().conversations) {
    if (!canSee(ctx, c)) continue;
    const found = messagesOf(c.id)
      .flatMap((m) => m.attachments)
      .find((a) => a.id === ctx.params.attachment_id);
    if (found) {
      found.url_expires_at = new Date(now().getTime() + SIGNED_URL_MINUTES * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
      return ok(found);
    }
  }
  return notFound(ctx.request);
}

/**
 * Keeps the booking chat in step with a booking change (called by the agency booking actions):
 * status for the list chip; on assign the companion joins (G-60), on re-assign the previous one leaves.
 */
export function syncConversation(booking: Booking): void {
  const c = getDb().conversations.find((row) => row.id === booking.conversation_id || row.booking_id === booking.id);
  if (!c) return;
  c.booking_status = booking.status;
  const companion = booking.status === 'assigned' ? booking.companion : null;
  if (!companion) return;
  const current = c.participants.find((p) => p.role === 'companion');
  if (current?.user_id === companion.id) return;
  c.participants = c.participants.filter((p) => p.role !== 'companion');
  c.participants.push({ user_id: companion.id, role: 'companion', display_name: companion.display_name, avatar_url: companion.avatar_url, joined_at: nowIso() });
  c.updated_at = nowIso();
}

export const conversationHandlers = [
  handle('conversationsList', list),
  handle('conversationsGet', get),
  handle('conversationsListMessages', listMessages),
  handle('conversationsSendMessage', send),
  handle('conversationsMarkRead', markRead),
  handle('conversationsGetTyping', typing),
  handle('conversationsSendTyping', sendTyping),
  handle('attachmentsGetSignedUrl', attachment),
];
