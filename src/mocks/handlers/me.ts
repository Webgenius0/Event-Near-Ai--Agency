import type { Schema } from '@/lib/api/types';
import { getDb } from '../db';
import { handle, noContent, notFound, ok, validation } from '../engine';
import { zhOrEn } from '../messages';
import { jsonBody } from './agency';

const LANGUAGES = ['en', 'zh-Hans'];
const US_PHONE = /^\+1[2-9]\d{9}$/;

/** No saved preferences yet: everything on, in the app and by email (push is mobile only). */
function preferencesOf(userId: string): Schema<'NotificationPreferences'> {
  return getDb().notificationPreferences[userId] ?? { push_enabled: false, email_enabled: true, types: [] };
}

export const meHandlers = [
  // ISO-S: always the caller.
  handle('meGet', ({ request, user }) => {
    const me = getDb().users.find((u) => u.id === user!.id);
    return me ? ok(me) : notFound(request);
  }),
  // ISO-S: the caller edits only their own name, phone or language (UpdateMeRequest; used by the dashboard
  // language switch, G-06 top bar).
  handle('meUpdate', async (ctx) => {
    const me = getDb().users.find((u) => u.id === ctx.user!.id);
    if (!me) return notFound(ctx.request);
    const body = await jsonBody<Schema<'UpdateMeRequest'>>(ctx.request);
    const errors: Record<string, string[]> = {};
    const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
    if (!has('full_name') && !has('phone') && !has('language')) errors.body = [zhOrEn(ctx.lang, '请至少修改一项。', 'Change at least one field.')];
    const name = typeof body.full_name === 'string' ? body.full_name.trim() : undefined;
    if (has('full_name') && (!name || name.length > 120)) errors.full_name = [zhOrEn(ctx.lang, '请输入 1–120 个字符的姓名。', 'Enter a name of 1–120 characters.')];
    if (has('phone') && (typeof body.phone !== 'string' || !US_PHONE.test(body.phone))) errors.phone = [zhOrEn(ctx.lang, '请输入有效的美国电话号码。', 'Enter a valid US phone number.')];
    if (has('language') && !LANGUAGES.includes(String(body.language))) errors.language = [zhOrEn(ctx.lang, '请选择 English 或简体中文。', 'Choose English or Simplified Chinese.')];
    if (Object.keys(errors).length) return validation(ctx.request, errors);
    if (name !== undefined) me.full_name = name;
    if (has('phone')) me.phone = body.phone!;
    if (has('language')) me.language = body.language!;
    return ok(me);
  }),
  // G-82 Change password (ISO-S): the demo account's password, same rule as reset (8+ characters with a number).
  // v0.5.0: while `must_change_password` is true (temporary password) `current_password` is not asked for.
  handle('meChangePassword', async (ctx) => {
    const account = getDb().accounts.find((a) => a.user_id === ctx.user!.id);
    if (!account) return notFound(ctx.request);
    const body = await jsonBody<Schema<'ChangePasswordRequest'>>(ctx.request);
    const errors: Record<string, string[]> = {};
    const temporary = ctx.user!.must_change_password === true;
    if (!temporary && (!body.current_password || body.current_password !== account.password)) {
      errors.current_password = [zhOrEn(ctx.lang, '当前密码不正确。', 'Your current password is not correct.')];
    }
    if (!body.password || body.password.length < 8 || !/\d/.test(body.password)) errors.password = [zhOrEn(ctx.lang, '密码至少 8 个字符，并包含一个数字。', 'Use at least 8 characters, including a number.')];
    if (body.password_confirmation !== body.password) errors.password_confirmation = [zhOrEn(ctx.lang, '两次输入的密码不一致。', 'The passwords do not match.')];
    if (Object.keys(errors).length) return validation(ctx.request, errors);
    account.password = body.password!;
    ctx.user!.must_change_password = false;
    return noContent();
  }),
  // G-82 Notifications card (ISO-S): the caller's own preferences.
  handle('meGetNotificationPreferences', ({ user }) => ok(preferencesOf(user!.id))),
  handle('meUpdateNotificationPreferences', async (ctx) => {
    const body = await jsonBody<Schema<'NotificationPreferences'>>(ctx.request);
    const valid =
      typeof body.push_enabled === 'boolean' &&
      typeof body.email_enabled === 'boolean' &&
      Array.isArray(body.types) &&
      body.types.every((t) => typeof t.type === 'string' && typeof t.in_app === 'boolean' && typeof t.push === 'boolean' && typeof t.email === 'boolean');
    if (!valid) return validation(ctx.request, { types: [zhOrEn(ctx.lang, '请检查通知设置。', 'Check the notification settings.')] });
    getDb().notificationPreferences[ctx.user!.id] = { push_enabled: body.push_enabled!, email_enabled: body.email_enabled!, types: body.types! };
    return ok(getDb().notificationPreferences[ctx.user!.id]);
  }),
  handle('configGet', () => ok(getDb().appConfig)),
];
