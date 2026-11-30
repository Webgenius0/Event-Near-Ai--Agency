import { AgencyShell } from '@/features/agency/components/agency-shell';

/** Agency Dashboard frame (Phase 1C, G-06): sidebar + top bar. Super Admin is a separate app (ADR-015). */
export default function AgencyLayout({ children }: { children: React.ReactNode }) {
  return <AgencyShell>{children}</AgencyShell>;
}
