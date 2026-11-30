import { apiClient } from '../client';
import type { Booking, ListQuery, Page } from '../types';

/** Booking reads for the web portals. Paths are the contract's (docs/08 §7); the surface follows the role. */
export type BookingSurface = 'agency' | 'admin';

export interface BookingsRepository {
  list(surface: BookingSurface, query: ListQuery, signal?: AbortSignal): Promise<Page<Booking>>;
  get(surface: BookingSurface, bookingId: string): Promise<Booking>;
  exportCsv(surface: BookingSurface, query: ListQuery): Promise<{ blob: Blob; filename: string }>;
}

export const bookingsRepository: BookingsRepository = {
  list: (surface, query, signal) => apiClient.page<Booking>(`/${surface}/bookings`, query, signal),
  get: (surface, bookingId) => apiClient.get<Booking>(`/${surface}/bookings/${encodeURIComponent(bookingId)}`),
  exportCsv: (surface, query) => apiClient.file(`/${surface}/exports/bookings`, { ...query, page: undefined, perPage: undefined }),
};
