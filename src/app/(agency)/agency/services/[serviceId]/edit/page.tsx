import { EditServicePage } from '@/features/agency/services/service-form';

/** G-31. */
export default async function AgencyEditServicePage({ params }: { params: Promise<{ serviceId: string }> }) {
  const { serviceId } = await params;
  return <EditServicePage serviceId={decodeURIComponent(serviceId)} />;
}
