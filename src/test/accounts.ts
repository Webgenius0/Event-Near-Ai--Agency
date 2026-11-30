import { session } from '@/lib/api/session';

export const DEMO_PASSWORD = 'EverNear-demo-2026';
export const HUDSON_ADMIN = 'olivia.hartman@hudsoncare.example'; // agency 11
export const LOTUS_ADMIN = 'kenneth.yip@lotusbridge.example'; // agency 12
export const SUPER_ADMIN = 'avery.collins@evernear.example';
export const FAMILY = 'grace.chen@example.com';

/** Signs in through the real client + MSW (session cookie in jsdom's document.cookie). */
export async function signIn(email: string) {
  const result = await session.login(email, DEMO_PASSWORD);
  if (result.kind === 'two_factor') return session.verifyTwoFactor(result.challengeId, '246810');
  return result.user;
}
