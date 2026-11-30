import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { clientFeatures } from '@/config/features';
import { LOCALE_COOKIE } from '@/config/routes';
import { APP_TIME_ZONE } from '@/lib/format';
import { resolveLocale } from './config';
import { messagesFor } from './messages';

/** No locale in the URL: the language comes from the user's profile (cookie set by session.ts). */
export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = resolveLocale(store.get(LOCALE_COOKIE)?.value, clientFeatures.pseudoLocale);
  return { locale, messages: messagesFor(locale), timeZone: APP_TIME_ZONE };
});
