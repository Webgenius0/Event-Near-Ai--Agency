/**
 * EverNear app links used by the web fallback pages (BUG-005, NFR-21).
 * - `evernear://app/...` is the only app scheme configured today; https App Links / Universal Links wait for
 *   the domain (Q-003). The email link format must match the mobile router (`/auth/invite/{token}`,
 *   `/auth/reset-password?token=&email=`).
 * - Store links are hidden until their URLs exist (NFR-25 — no dead link): set them at build time.
 */
export const APP_SCHEME_BASE = 'evernear://app';

export interface StoreLinks {
  appStore: string | null;
  googlePlay: string | null;
}

function readHttpsUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

// Literal `process.env.NEXT_PUBLIC_*` reads so Next inlines them at build time.
export const storeLinks: StoreLinks = {
  appStore: readHttpsUrl(process.env.NEXT_PUBLIC_APP_STORE_URL),
  googlePlay: readHttpsUrl(process.env.NEXT_PUBLIC_PLAY_STORE_URL),
};

/** Same path + query in the app (`evernear://app/auth/invite/{token}`). */
export function appDeepLink(pathAndQuery: string): string {
  return `${APP_SCHEME_BASE}${pathAndQuery.startsWith('/') ? '' : '/'}${pathAndQuery}`;
}
