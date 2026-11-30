import { FamilyDetails } from '@/features/agency/families/family-details';

/** G-22–G-26. A family who never booked this agency renders Not found (ISO-A). */
export default async function AgencyFamilyPage({ params }: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  return <FamilyDetails familyId={decodeURIComponent(familyId)} />;
}
