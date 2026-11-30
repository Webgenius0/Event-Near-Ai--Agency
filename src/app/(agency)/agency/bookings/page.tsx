import { Suspense } from 'react';
import { AgencyBookingsPage } from '@/features/agency/bookings/bookings-page';

/** G-35–G-37, G-47–G-48. `?view=requests|unassigned` opens a list view (useSearchParams needs Suspense). */
export default function AgencyBookingsRoute() {
  return (
    <Suspense>
      <AgencyBookingsPage />
    </Suspense>
  );
}
