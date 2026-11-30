import { BookingDetails } from '@/features/agency/bookings/booking-details';

/** G-38–G-46, G-49. Another agency's booking id renders Not found (ISO-A). */
export default async function AgencyBookingPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  return <BookingDetails bookingId={decodeURIComponent(bookingId)} />;
}
