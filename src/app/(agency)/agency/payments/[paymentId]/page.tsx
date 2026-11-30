import { PaymentDetails } from '@/features/agency/payments/payment-details';

/** G-64, G-65. Another agency's payment renders Not found (ISO-A). */
export default async function AgencyPaymentPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  return <PaymentDetails paymentId={decodeURIComponent(paymentId)} />;
}
