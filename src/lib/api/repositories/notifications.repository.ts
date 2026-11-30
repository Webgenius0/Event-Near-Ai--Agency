import { apiClient } from '../client';
import type { AppNotification, ListQuery, Page } from '../types';

/** Own notifications (ISO-S). `meta.unread_count` drives the bell badge (G-83). */
export const notificationsRepository = {
  list: async (query: ListQuery, signal?: AbortSignal): Promise<Page<AppNotification> & { unreadCount: number }> => {
    const page = await apiClient.page<AppNotification>('/notifications', query, signal);
    return { ...page, unreadCount: (page.meta as { unread_count?: number }).unread_count ?? 0 };
  },
  markRead: (notificationId: string) => apiClient.post<void>(`/notifications/${encodeURIComponent(notificationId)}/read`),
  markAllRead: () => apiClient.post<void>('/notifications/read-all'),
};
