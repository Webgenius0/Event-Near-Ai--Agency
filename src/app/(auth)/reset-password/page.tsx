import { ResetPasswordForm } from '@/components/auth/reset-password-form';

/** G-03 / G-04 (S-03 / S-04): opened from the reset email. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; email?: string }> }) {
  const { token, email } = await searchParams;
  return <ResetPasswordForm token={typeof token === 'string' ? token : null} email={typeof email === 'string' ? email : null} />;
}
