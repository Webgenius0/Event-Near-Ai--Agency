import type { AppLocale } from '@/lib/format';
import en from './en.json';
import zhHans from './zh-Hans.json';
import { pseudoMessages } from './pseudo';
import type { Messages } from './pseudo';

export type AppMessages = typeof en;

export function messagesFor(locale: AppLocale): AppMessages {
  if (locale === 'zh-Hans') return zhHans;
  if (locale === 'en-XA') return pseudoMessages(en) as unknown as AppMessages;
  return en;
}

export type { Messages };
