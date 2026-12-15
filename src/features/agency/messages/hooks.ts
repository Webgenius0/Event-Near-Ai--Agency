'use client';

import * as React from 'react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/api/query-keys';
import { conversationsRepository } from '@/lib/api/repositories/conversations.repository';
import type { SendMessageInput } from '@/lib/api/repositories/conversations.repository';
import type { ListQuery } from '@/lib/api/types';
import { useSessionStore } from '@/stores/session.store';

/**
 * Booking chats for the agency (G-57–G-61). There is no real-time server in Phase 1, so open threads and the
 * unread badge poll; the real app swaps this for push / websockets without changing the screens.
 */
export const THREAD_POLL_MS = 15_000;
export const UNREAD_POLL_MS = 30_000;
/** "Who is typing" check while a thread is open; also how often this side says "I am typing". */
export const TYPING_POLL_MS = 3_000;
const MESSAGES_PAGE_SIZE = 30;

function useChatKey() {
  const user = useSessionStore((s) => s.user);
  return { enabled: user !== null, key: (...rest: unknown[]) => queryKeys.agency(user, 'chat', ...rest), root: queryKeys.agency(user, 'chat') };
}

export function useConversations(query: ListQuery) {
  const { enabled, key } = useChatKey();
  return useQuery({ queryKey: key('list', query), queryFn: ({ signal }) => conversationsRepository.list(query, signal), enabled, placeholderData: keepPreviousData });
}

/** Conversations with unread messages (meta.total) — the nav badge. */
export function useUnreadConversationCount() {
  const { enabled, key } = useChatKey();
  return useQuery({
    queryKey: key('unread-count'),
    queryFn: async ({ signal }) => (await conversationsRepository.list({ page: 1, perPage: 1, filter: { unread: true } }, signal)).meta.total,
    enabled,
    refetchInterval: UNREAD_POLL_MS,
  });
}

export function useConversation(conversationId: string) {
  const { enabled, key } = useChatKey();
  return useQuery({ queryKey: key('conversation', conversationId), queryFn: () => conversationsRepository.get(conversationId), enabled });
}

/** Newest page first (contract order); the thread shows them oldest → newest. */
export function useMessages(conversationId: string) {
  const { enabled, key } = useChatKey();
  return useInfiniteQuery({
    queryKey: key('conversation', conversationId, 'messages'),
    queryFn: ({ pageParam, signal }) => conversationsRepository.messages(conversationId, { page: pageParam, perPage: MESSAGES_PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.last_page ? last.meta.page + 1 : undefined),
    enabled,
    refetchInterval: THREAD_POLL_MS,
  });
}

/** The other participants typing right now (the server forgets a signal after a few seconds). */
export function useTyping(conversationId: string) {
  const { enabled, key } = useChatKey();
  return useQuery({
    queryKey: key('conversation', conversationId, 'typing'),
    queryFn: ({ signal }) => conversationsRepository.typing(conversationId, signal),
    enabled,
    refetchInterval: TYPING_POLL_MS,
  });
}

/** Returns a callback for each keystroke; it tells the others "I am typing" at most once per TYPING_POLL_MS. */
export function useSendTyping(conversationId: string) {
  const lastSent = React.useRef(0);
  return React.useCallback(() => {
    const now = Date.now();
    if (now - lastSent.current < TYPING_POLL_MS) return;
    lastSent.current = now;
    conversationsRepository.sendTyping(conversationId).catch(() => undefined);
  }, [conversationId]);
}

export function useAttachmentUrl(attachmentId: string, enabled: boolean) {
  const { enabled: signedIn, key } = useChatKey();
  return useQuery({ queryKey: key('attachment', attachmentId), queryFn: () => conversationsRepository.attachment(attachmentId), enabled: signedIn && enabled, staleTime: 60_000 });
}

/** Refreshes every chat query of this user (list, badge, thread) after a send or a read. */
function useRefreshChats() {
  const client = useQueryClient();
  const { root } = useChatKey();
  return () => client.invalidateQueries({ queryKey: root });
}

export function useSendMessage(conversationId: string) {
  const refresh = useRefreshChats();
  return useMutation({ mutationFn: (input: SendMessageInput) => conversationsRepository.send(conversationId, input), onSuccess: () => refresh() });
}

export function useMarkRead(conversationId: string) {
  const client = useQueryClient();
  const { key } = useChatKey();
  return useMutation({
    mutationFn: () => conversationsRepository.markRead(conversationId),
    // Only the list and the badge change; the open thread keeps its messages.
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: key('list') }), client.invalidateQueries({ queryKey: key('unread-count') }), client.invalidateQueries({ queryKey: key('conversation', conversationId), exact: true })]);
    },
  });
}
