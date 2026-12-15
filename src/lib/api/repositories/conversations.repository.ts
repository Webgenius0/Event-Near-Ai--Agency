import { apiClient } from '../client';
import type { Conversation, ImageAttachment, ListQuery, Message, TypingState } from '../types';

/**
 * Booking chats (`/conversations*`, ISO-P): shared by every chat role. The agency sees only its own
 * agency's conversations; another conversation id answers 404.
 */
const id = (value: string) => encodeURIComponent(value);

export interface SendMessageInput {
  body: string;
  images: readonly File[];
  /** One UUID per message draft: a retry sends the same id, so the message is never created twice. */
  clientMessageId: string;
}

export const conversationsRepository = {
  list: (query: ListQuery, signal?: AbortSignal) => apiClient.page<Conversation>('/conversations', query, signal),
  get: (conversationId: string) => apiClient.get<Conversation>(`/conversations/${id(conversationId)}`),
  messages: (conversationId: string, query: ListQuery, signal?: AbortSignal) => apiClient.page<Message>(`/conversations/${id(conversationId)}/messages`, query, signal),
  send: (conversationId: string, input: SendMessageInput) => {
    const form = new FormData();
    if (input.body.trim()) form.append('body', input.body.trim());
    // `images[]` (PHP array convention): repeated `images` parts would keep only the last file on Laravel (TASK-093).
    for (const image of input.images) form.append('images[]', image, image.name);
    form.append('client_message_id', input.clientMessageId);
    return apiClient.post<Message>(`/conversations/${id(conversationId)}/messages`, form);
  },
  markRead: (conversationId: string) => apiClient.post<void>(`/conversations/${id(conversationId)}/read`),
  /** "I am typing": a signal that expires on the server after a few seconds. */
  sendTyping: (conversationId: string) => apiClient.post<void>(`/conversations/${id(conversationId)}/typing`),
  /** The other participants typing right now (never the caller). */
  typing: (conversationId: string, signal?: AbortSignal) => apiClient.get<TypingState>(`/conversations/${id(conversationId)}/typing`, { signal }),
  attachment: (attachmentId: string) => apiClient.get<ImageAttachment>(`/attachments/${id(attachmentId)}`),
};
