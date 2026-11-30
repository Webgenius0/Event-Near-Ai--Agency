import { Suspense } from 'react';
import { SchedulePage } from '@/features/agency/schedule/schedule-page';

/** G-50–G-56. `?view=month|week|day&date=YYYY-MM-DD&companion=<id>` (useSearchParams needs Suspense). */
export default function AgencyScheduleRoute() {
  return (
    <Suspense>
      <SchedulePage />
    </Suspense>
  );
}
