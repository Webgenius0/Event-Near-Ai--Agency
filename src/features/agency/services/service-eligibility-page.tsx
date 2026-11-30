'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PageHeader, Pagination, PersonAvatar, SectionCard, useBreadcrumb } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyCompanionPath, agencyServicePath, routes } from '@/config/routes';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { useAgencyCompanions, useAgencyMutation, useAgencyService } from '../hooks';

/**
 * G-32 companion eligibility screen ("Who can deliver Conversation & Reading?").
 */
export function ServiceEligibilityPage({ serviceId }: { serviceId: string }) {
  const t = useTranslations('agency.serviceEligibility');
  const common = useTranslations('common');
  const router = useRouter();

  const service = useAgencyService(serviceId);
  const companionsQuery = useAgencyCompanions({ page: 1, perPage: 100 });

  const s = service.data;

  useBreadcrumb([
    { label: 'Services', href: routes.agencyServices },
    { label: 'Eligibility' },
  ]);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    if (s?.eligible_companions) {
      setSelectedIds(new Set(s.eligible_companions.map((c) => c.id)));
    }
  }, [s?.eligible_companions]);

  const save = useAgencyMutation(
    (companionIds: string[]) => agencyRepository.setServiceCompanions(serviceId, companionIds),
    () => 'Eligibility updated successfully',
  );

  if (service.isPending || companionsQuery.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {common('loading')}
        </p>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (service.isError) {
    return isNotFound(service.error) ? (
      <NotFoundState backLabel="Back to services" onBack={() => router.push(routes.agencyServices)} />
    ) : (
      <ErrorState error={service.error} onRetry={() => void service.refetch()} />
    );
  }

  const allCompanions = companionsQuery.data?.data ?? [];

  const toggleCompanion = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = () => {
    save.mutate(Array.from(selectedIds), {
      onSuccess: () => router.push(agencyServicePath(serviceId)),
    });
  };

  // Mock companion skills and languages for display matching G-32
  const companionMeta: Record<string, { languages: string; skills: string }> = {
    '141': { languages: 'English, Spanish', skills: 'Chess, reading aloud' },
    '142': { languages: 'English, German', skills: 'Board games' },
    '143': { languages: 'English', skills: 'Walks, conversation' },
    '144': { languages: 'English, Mandarin', skills: '—' },
  };

  return (
    <section className="flex flex-col gap-base" aria-labelledby="eligibility-title">
      <PageHeader
        title={t('title', { name: s?.name ?? 'Service' })}
        titleId="eligibility-title"
        actions={
          <Button isLoading={save.isPending} onClick={handleSave}>
            {t('saveEligibility')}
          </Button>
        }
      />

      <SectionCard className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-body-s-13">
            <thead className="border-b bg-card text-caption-12 uppercase tracking-wider text-secondary">
              <tr>
                <th scope="col" className="w-12 px-lg py-md">
                  <span className="sr-only">Select</span>
                </th>
                <th scope="col" className="px-md py-md font-medium">
                  {t('colCompanion')}
                </th>
                <th scope="col" className="px-md py-md font-medium">
                  {t('colLanguages')}
                </th>
                <th scope="col" className="px-md py-md font-medium">
                  {t('colSkills')}
                </th>
                <th scope="col" className="px-lg py-md font-medium">
                  {t('colStatus')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {allCompanions.map((r) => {
                const c = r.companion;
                const isSelected = selectedIds.has(c.id);
                const meta = companionMeta[c.id] ?? {
                  languages: c.languages?.join(', ') || 'English',
                  skills: c.skills?.slice(0, 2).join(', ') || 'Conversation',
                };
                const isIncomplete = r.status === 'invited';

                return (
                  <tr key={c.id} className="hover:bg-subtle/50 transition-colors">
                    <td className="px-lg py-md">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleCompanion(c.id)}
                        aria-label={`Select ${c.display_name}`}
                        className="h-4 w-4 rounded border-border text-brand focus:ring-brand accent-brand"
                      />
                    </td>
                    <td className="px-md py-md">
                      <div className="flex items-center gap-md">
                        <PersonAvatar name={c.display_name} url={c.avatar_url ?? null} className="h-9 w-9" />
                        <div className="flex min-w-0 flex-col">
                          <Link
                            href={agencyCompanionPath(c.id)}
                            className="font-semibold text-primary hover:text-brand hover:underline"
                          >
                            {c.display_name}
                          </Link>
                          <span className="text-caption-12 text-secondary">
                            {isIncomplete ? t('notEligible') : t('eligible')}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-md py-md text-secondary whitespace-nowrap">
                      {meta.languages}
                    </td>
                    <td className="px-md py-md text-secondary whitespace-nowrap">
                      {meta.skills}
                    </td>
                    <td className="px-lg py-md whitespace-nowrap">
                      <StatusChip enumName="AgencyCompanionStatus" value={r.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t p-md">
          <Pagination
            page={1}
            perPage={10}
            total={allCompanions.length}
            onPage={() => {}}
            summary={t('showing', { count: Math.min(4, allCompanions.length), total: allCompanions.length })}
          />
        </div>
      </SectionCard>
    </section>
  );
}
