import type { Schema } from '@/lib/api/types';

/** Server `message` per ErrorCode, localised by Accept-Language (docs/domain-lexicon.md §5.2). */
type Code = Schema<'ErrorCode'>;
const MESSAGES: Record<'en' | 'zh-Hans', Record<Code | 'WRONG_LOGIN' | 'NOT_MOCKED', string>> = {
  en: {
    VALIDATION_ERROR: 'Please check the highlighted fields.',
    WRONG_LOGIN: 'Email or password is incorrect.',
    UNAUTHENTICATED: 'Your session ended. Please log in again.',
    FORBIDDEN: "You don't have access to this area.",
    EMAIL_NOT_VERIFIED: 'Verify your email to book a visit.',
    PASSWORD_CHANGE_REQUIRED: 'Set your own password to continue.',
    NOT_FOUND: "We couldn't find this page. It may have been removed.",
    CONFLICT: "This was just updated by someone else. We've refreshed it.",
    SLOT_UNAVAILABLE: 'That time is no longer available.',
    PAYMENT_FAILED: 'Your card was declined. No booking was created and you were not charged.',
    RATE_LIMITED: 'Too many attempts. Please wait and try again.',
    SERVER_ERROR: 'Something went wrong on our side. Please try again.',
    NOT_MOCKED: 'This part of the demo is not available yet.',
  },
  'zh-Hans': {
    VALIDATION_ERROR: '请检查标出的字段。',
    WRONG_LOGIN: '邮箱或密码不正确。',
    UNAUTHENTICATED: '登录已过期，请重新登录。',
    FORBIDDEN: '您无权访问此页面。',
    EMAIL_NOT_VERIFIED: '请先验证邮箱，再预约探访。',
    PASSWORD_CHANGE_REQUIRED: '请先设置您自己的密码，再继续。',
    NOT_FOUND: '找不到此页面，可能已被删除。',
    CONFLICT: '此内容刚被他人更新，已为您刷新。',
    SLOT_UNAVAILABLE: '该时间已不可预约。',
    PAYMENT_FAILED: '您的银行卡被拒绝。预约未创建，也未扣款。',
    RATE_LIMITED: '尝试次数过多，请稍后重试。',
    SERVER_ERROR: '系统出现问题，请稍后重试。',
    NOT_MOCKED: '演示版暂未提供此功能。',
  },
};

export function serverMessage(key: Code | 'WRONG_LOGIN' | 'NOT_MOCKED', acceptLanguage: string | null): string {
  const lang = acceptLanguage?.toLowerCase().startsWith('zh') ? 'zh-Hans' : 'en';
  return MESSAGES[lang][key];
}

/** Inline mock copy for field errors: 简中 when Accept-Language asks for it. */
export function zhOrEn(acceptLanguage: string | null, zh: string, en: string): string {
  return acceptLanguage?.toLowerCase().startsWith('zh') ? zh : en;
}
