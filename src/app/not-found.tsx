import { FileQuestion } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { focusRing } from '@/components/ui/focus';
import { routes } from '@/config/routes';
import { cn } from '@/lib/utils';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-base p-base text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-subtle">
        <FileQuestion aria-hidden className="h-6 w-6 text-icon-brand" />
      </span>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="max-w-md text-secondary">{t('body')}</p>
      <Link href={routes.login} className={cn('inline-flex min-h-11 items-center rounded-md bg-action-primary px-base font-medium text-on-brand hover:bg-action-primary-pressed', focusRing)}>
        {t('goHome')}
      </Link>
    </main>
  );
}
