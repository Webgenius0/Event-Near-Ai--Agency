import { CompanionProfile } from '@/features/agency/companions/companion-profile';

/** G-12–G-19. Another agency's companion id renders Not found (ISO-A). */
export default async function AgencyCompanionPage({ params }: { params: Promise<{ companionId: string }> }) {
  const { companionId } = await params;
  return <CompanionProfile companionId={decodeURIComponent(companionId)} />;
}
