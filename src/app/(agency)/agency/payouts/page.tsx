import { redirect } from 'next/navigation';
import { routes } from '@/config/routes';

/** ADR-018: agencies collect family payments directly — there is no platform payout setup. Old links land on Payments. */
export default function AgencyPayoutsPage() {
  redirect(routes.agencyPayments);
}
