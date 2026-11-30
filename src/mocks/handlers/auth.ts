import type { Schema } from '@/lib/api/types';
import { getDb, now } from '../db';
import { createSessionToken, fail, handle, noContent, notFound, ok, revokeSessionToken, sessionCookieHeader, validation } from '../engine';
import { serverMessage } from '../messages';

type User = Schema<'User'>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Mock-only password-reset token (the same value the mobile mock accepts). */
export const DEMO_RESET_TOKEN = 'demo-reset-token';
const challenges = new Map<string, { userId: string; expiresAt: number }>();

function startSession(user: User): Response {
  const token = createSessionToken(user.id);
  // Web cookie session → `token` is null (docs/08 §2). Mobile reads the bearer token from its own mock.
  return ok<Schema<'AuthSession'>>({ token: null, user }, { headers: { 'Set-Cookie': sessionCookieHeader(token) } });
}

export const authHandlers = [
  handle('authLogin', async ({ request, lang }) => {
    const body = (await request.json().catch(() => ({}))) as Partial<Schema<'LoginRequest'>>;
    const errors: Record<string, string[]> = {};
    if (!body.email || !EMAIL_RE.test(body.email)) errors.email = [lang?.startsWith('zh') ? '请输入有效的电子邮箱地址。' : 'Enter a valid email address.'];
    if (!body.password) errors.password = [lang?.startsWith('zh') ? '请输入密码。' : 'Enter your password.'];
    if (Object.keys(errors).length) return validation(request, errors);

    const db = getDb();
    const loginEmail = body.email!.trim().toLowerCase();
    const isSimpleAgency = loginEmail === 'agency@gmail.com' && body.password === '12345678';
    const account = isSimpleAgency
      ? db.accounts.find((a) => a.email.toLowerCase() === 'olivia.hartman@hudsoncare.example')
      : db.accounts.find((a) => a.email.toLowerCase() === loginEmail);
    if (!account || (!isSimpleAgency && account.password !== body.password)) return validation(request, { email: [serverMessage('WRONG_LOGIN', lang)] });
    const user = db.users.find((u) => u.id === account.user_id);
    if (!user) return validation(request, { email: [serverMessage('WRONG_LOGIN', lang)] });
    if (user.status === 'suspended') return fail(request, 403, 'FORBIDDEN');

    if (user.role === 'super_admin') {
      const challengeId = `chl-${Math.random().toString(36).slice(2, 10)}`;
      const expiresAt = now().getTime() + 10 * 60_000;
      challenges.set(challengeId, { userId: user.id, expiresAt });
      return ok<Schema<'TwoFactorChallenge'>>({ two_factor_required: true, challenge_id: challengeId, expires_at: new Date(expiresAt).toISOString() });
    }
    return startSession(user);
  }),

  handle('authVerifyTwoFactor', async ({ request, lang }) => {
    const body = (await request.json().catch(() => ({}))) as Partial<Schema<'TwoFactorVerifyRequest'>>;
    const zh = lang?.startsWith('zh');
    if (!body.code || !/^\d{6}$/.test(body.code)) return validation(request, { code: [zh ? '请输入 6 位验证码。' : 'Enter the 6-digit code.'] });
    const challenge = body.challenge_id ? challenges.get(body.challenge_id) : undefined;
    if (!challenge || challenge.expiresAt < now().getTime()) {
      return validation(request, { code: [zh ? '验证码已过期，请重新登录。' : 'This code has expired. Log in again to get a new one.'] });
    }
    const db = getDb();
    const account = db.accounts.find((a) => a.user_id === challenge.userId);
    if (!account || account.two_factor_code !== body.code) return validation(request, { code: [zh ? '验证码不正确。' : 'That code is incorrect.'] });
    challenges.delete(body.challenge_id!);
    const user = db.users.find((u) => u.id === challenge.userId)!;
    return startSession(user);
  }),

  handle('authLogout', ({ token }) => {
    if (token) revokeSessionToken(token);
    return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookieHeader(null) } });
  }),

  // A reset link is "sent" whether or not the email exists (no account enumeration).
  handle('authForgotPassword', () => noContent(202)),

  // G-03 / S-03. Only the demo token is valid (no email is sent in Phase 1, docs/domain-lexicon.md §7).
  handle('authResetPassword', async ({ request, lang }) => {
    const body = (await request.json().catch(() => ({}))) as Partial<Schema<'ResetPasswordRequest'>>;
    const zh = lang?.startsWith('zh');
    const account = getDb().accounts.find((a) => a.email.toLowerCase() === (body.email ?? '').toLowerCase());
    if (!account || body.token !== DEMO_RESET_TOKEN) {
      return validation(request, { token: [zh ? '此重置链接无效或已过期，请重新申请。' : 'This reset link is invalid or has expired. Request a new one.'] });
    }
    const errors: Record<string, string[]> = {};
    if (!body.password || body.password.length < 8 || !/\d/.test(body.password)) errors.password = [zh ? '密码至少 8 个字符，并包含一个数字。' : 'Use at least 8 characters, including a number.'];
    if (body.password_confirmation !== body.password) errors.password_confirmation = [zh ? '两次输入的密码不一致。' : 'The passwords do not match.'];
    if (Object.keys(errors).length) return validation(request, errors);
    account.password = body.password!;
    return noContent(204);
  }),

  // C-01–C-04 / BUG-005 desktop fallback. Unknown token → 404; expired / revoked → 200 with that status.
  handle('authGetInvitation', ({ request, params }) => {
    const db = getDb();
    const link = db.invitationLinks.find((l) => l.token === params.invitation_token);
    const invitation = link && db.invitations.find((i) => i.id === link.invitation_id);
    if (!invitation) return notFound(request);
    if (invitation.status === 'pending' && new Date(invitation.expires_at).getTime() < now().getTime()) invitation.status = 'expired';
    return ok<Schema<'InvitationPreview'>>({
      status: invitation.status,
      agency: invitation.agency,
      email_masked: maskEmail(invitation.email),
      existing_account: invitation.existing_account,
      expires_at: invitation.expires_at,
    });
  }),
];

/** Same masking as the mobile mock: first letter + domain. */
function maskEmail(email: string): string {
  const at = email.indexOf('@');
  return at < 1 ? '***' : `${email[0]}***${email.slice(at)}`;
}

export function resetAuthHandlersForTests(): void {
  challenges.clear();
}
