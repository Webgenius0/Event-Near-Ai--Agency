import type { Schema } from '@/lib/api/types';

type BookingStatus = Schema<'BookingStatus'>;

/**
 * A booking chat stays open while the booking is active or completed, and becomes read-only once the
 * request is declined, cancelled or expired (Proposed — the retention period is TBD, REQ-F-009.5).
 * The server is the authority: sending to a closed chat answers 409, which the UI also handles.
 */
export const CLOSED_CONVERSATION_STATUSES: readonly BookingStatus[] = ['declined', 'cancelled', 'expired'];

export function isConversationClosed(status: BookingStatus): boolean {
  return CLOSED_CONVERSATION_STATUSES.includes(status);
}

/** Longest message text (contract MessageCreate.body maxLength). */
export const MESSAGE_MAX_LENGTH = 2000;
