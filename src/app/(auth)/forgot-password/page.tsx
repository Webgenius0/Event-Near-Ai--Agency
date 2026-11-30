import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

/** G-02 / S-02. `?email=` pre-fills the field (from "Request a new link"). */
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return <ForgotPasswordForm initialEmail={typeof email === 'string' ? email : ''} />;
}
