import type { Metadata, Viewport } from 'next';
import { Fraunces, Noto_Sans_SC, Outfit } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { AppProviders } from '@/components/providers/app-providers';
import './globals.css';

const outfit = Outfit({ subsets: ['latin'], variable: '--font-outfit', display: 'swap' });
// CJK font: no preload (large); next/font serves unicode-range subsets on demand.
const notoSansSc = Noto_Sans_SC({ weight: ['400', '500', '600', '700'], variable: '--font-noto-sc', display: 'swap', preload: false });
// Wordmark serif ("Compeni AI" in the dashboard sidebar, G-06): token font.family.serif = Fraunces (SIL OFL).
const fraunces = Fraunces({ subsets: ['latin'], weight: '400', variable: '--font-fraunces', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Compeni AI', template: '%s · Compeni AI' },
  description: 'Compeni AI Agency Dashboard',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  return (
    <html lang={locale} className={`${outfit.variable} ${notoSansSc.variable} ${fraunces.variable}`}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppProviders>{children}</AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
