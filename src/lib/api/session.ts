import { LOCALE_COOKIE, ROLE_HINT_COOKIE, isWebRole } from '@/config/routes';
import { getQueryClient } from '@/lib/query-client';
import { useSessionStore } from '@/stores/session.store';
import { apiClient, fetchCsrfCookie, setRequestLanguage, setUnauthenticatedHandler } from './client';
import type { AuthSession, TwoFactorChallenge, User } from './types';

/**
 * The only place that knows how the web session works (spine §2).
 * Phase 1: MSW session cookie. Phase 2: Sanctum SPA cookie (+ GET /sanctum/csrf-cookie first).
 * Web code never reads a token — `AuthSession.token` is null for cookie sessions.
 */
export type LoginResult =
  | { kind: 'session'; user: User }
  | { kind: 'two_factor'; challengeId: string; expiresAt: string };

function writeCookie(name: string, value: string | null): void {
  if (typeof document === 'undefined') return;
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
  document.cookie =
    value === null
      ? `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}`
      : `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${secure}`;
}

function isChallenge(data: AuthSession | TwoFactorChallenge): data is TwoFactorChallenge {
  return (data as TwoFactorChallenge).two_factor_required === true;
}

/** Called after login and after GET /me: user in the store, role hint for middleware, UI language. */
export function applySession(user: User): void {
  useSessionStore.getState().setUser(user);
  writeCookie(ROLE_HINT_COOKIE, isWebRole(user.role) ? user.role : 'other');
  writeCookie(LOCALE_COOKIE, user.language);
  setRequestLanguage(user.language);
}

/** Wipes everything the client holds for this user: query cache, session store, role hint (NFR-14). */
export function clearLocalSession(): void {
  getQueryClient().clear();
  useSessionStore.getState().clear();
  writeCookie(ROLE_HINT_COOKIE, null);
}

export const session = {
  async login(email: string, password: string): Promise<LoginResult> {
    // Sanctum SPA: a fresh XSRF-TOKEN before the session starts (no-op in mock mode).
    await fetchCsrfCookie();
    const data = await apiClient.post<AuthSession | TwoFactorChallenge>('/auth/login', { email, password });
    if (isChallenge(data)) return { kind: 'two_factor', challengeId: data.challenge_id, expiresAt: data.expires_at };
    applySession(data.user);
    return { kind: 'session', user: data.user };
  },

  async verifyTwoFactor(challengeId: string, code: string): Promise<User> {
    const data = await apiClient.post<AuthSession>('/auth/two-factor/verify', { challenge_id: challengeId, code });
    applySession(data.user);
    return data.user;
  },

  async me(): Promise<User> {
    const user = await apiClient.get<User>('/me');
    applySession(user);
    return user;
  },

  async logout(): Promise<void> {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearLocalSession();
    }
  },
};

/** 401 anywhere → wipe and go to login with ?next= (docs/08 §3). */
export function installUnauthenticatedRedirect(navigate: (url: string) => void): () => void {
  setUnauthenticatedHandler(() => {
    clearLocalSession();
    const here = typeof location !== 'undefined' ? location.pathname : '';
    if (here !== '/login') navigate(`/login${here && here !== '/' ? `?next=${encodeURIComponent(here)}` : ''}`);
  });
  return () => setUnauthenticatedHandler(null);
}
