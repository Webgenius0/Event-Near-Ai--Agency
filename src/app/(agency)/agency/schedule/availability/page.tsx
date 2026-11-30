import { Suspense } from 'react';
import { AvailabilityPage } from '@/features/agency/schedule/availability-page';

/** G-54 Team availability & agency-wide blocked dates. */
export default function AgencyScheduleAvailabilityRoute() {
  return (
    <Suspense>
      <AvailabilityPage />
    </Suspense>
  );
}
