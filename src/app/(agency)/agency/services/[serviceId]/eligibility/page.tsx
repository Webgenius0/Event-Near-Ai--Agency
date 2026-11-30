import { ServiceEligibilityPage } from '@/features/agency/services/service-eligibility-page';

interface Props {
  params: Promise<{ serviceId: string }>;
}

/** G-32 Companion eligibility */
export default async function AgencyServiceEligibilityRoute({ params }: Props) {
  const { serviceId } = await params;
  return <ServiceEligibilityPage serviceId={serviceId} />;
}
