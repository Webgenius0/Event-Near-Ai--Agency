import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { Toaster } from '@/components/ui/toast';
import { messagesFor } from '@/i18n/messages';
import { APP_TIME_ZONE } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { getQueryClient } from '@/lib/query-client';

export function renderWithProviders(ui: React.ReactElement, { locale = 'en' as AppLocale } = {}) {
  const client = getQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)} timeZone={APP_TIME_ZONE}>
        {ui}
        {/* The portal shell mounts it in the app; page tests need it to see mutation feedback. */}
        <Toaster />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
