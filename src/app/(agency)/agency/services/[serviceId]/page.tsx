import { ServiceDetails } from '@/features/agency/services/service-details';

/** G-29, G-30, G-33, G-34. Another agency's service id renders Not found (ISO-A). */
export default async function AgencyServicePage({ params }: { params: Promise<{ serviceId: string }> }) {
  const { serviceId } = await params;
  return <ServiceDetails serviceId={decodeURIComponent(serviceId)} />;
}
