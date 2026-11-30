import { apiClient } from '../client';
import type { Schema, User } from '../types';

export type NotificationPreferences = Schema<'NotificationPreferences'>;
export type UpdateMeRequest = Schema<'UpdateMeRequest'>;
export type ChangePasswordRequest = Schema<'ChangePasswordRequest'>;

/** The signed-in user's own account (ISO-S): G-82 account settings. */
export const meRepository = {
  update: (body: UpdateMeRequest) => apiClient.patch<User>('/me', body),
  changePassword: (body: ChangePasswordRequest) => apiClient.put<void>('/me/password', body),
  notificationPreferences: () => apiClient.get<NotificationPreferences>('/me/notification-preferences'),
  updateNotificationPreferences: (body: NotificationPreferences) => apiClient.put<NotificationPreferences>('/me/notification-preferences', body),
};
