'use client';

import * as React from 'react';
import { MessagesSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader, useBreadcrumb } from '@/components/dashboard';
import { routes } from '@/config/routes';
import { ConversationList } from './conversation-list';
import { ConversationThread } from './conversation-thread';

/** G-57 / G-61: unified two-pane Messages card with list on the left and prompt/empty state on the right. */
export function MessagesPage() {
  const t = useTranslations('agency.messages');
  const nav = useTranslations('nav');
  const [hasConversations, setHasConversations] = React.useState<boolean | null>(null);

  useBreadcrumb([
    { label: nav('messages'), href: routes.agencyMessages },
    { label: hasConversations === false ? t('breadcrumbEmpty') : t('listTitle') },
  ]);

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <div className="grid min-h-[34rem] overflow-hidden rounded-2xl border bg-card shadow-elevation-1-card lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <ConversationList onLoaded={(items) => setHasConversations(items.length > 0)} />
        <div className="hidden flex-col items-center justify-center gap-sm p-3xl text-center lg:flex">
          <span aria-hidden className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-subtle text-icon-brand">
            <MessagesSquare className="h-6 w-6" />
          </span>
          {hasConversations === false ? (
            <>
              <h2 className="text-heading-h4-16 font-semibold text-primary">{t('emptyTitle')}</h2>
              <p className="max-w-sm text-body-s-13 text-secondary">{t('emptyBody')}</p>
            </>
          ) : (
            <p className="max-w-sm text-body-s-13 text-secondary">{t('choose')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** G-58–G-60: unified two-pane Messages card with active conversation thread on the right. */
export function ConversationPage({ conversationId }: { conversationId: string }) {
  const t = useTranslations('agency.messages');
  const nav = useTranslations('nav');

  useBreadcrumb([
    { label: nav('messages'), href: routes.agencyMessages },
    { label: t('breadcrumbChat') },
  ]);

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader title={t('title')} />
      <div className="grid min-h-[34rem] overflow-hidden rounded-2xl border bg-card shadow-elevation-1-card lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <ConversationList activeId={conversationId} className="hidden lg:flex" />
        <ConversationThread conversationId={conversationId} />
      </div>
    </div>
  );
}
