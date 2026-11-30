import { create } from 'zustand';
import type { User } from '@/lib/api/types';

/**
 * Minimal session state (Zustand is for session/UI only; server data lives in TanStack Query).
 * Holds the signed-in user so query keys can include userId (+ agencyId) — spine §5.4.
 */
interface SessionState {
  user: User | null;
  setUser: (user: User | null) => void;
  clear: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  clear: () => set({ user: null }),
}));
