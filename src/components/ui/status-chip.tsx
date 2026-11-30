'use client';

import { Ban, CircleCheck, Clock, Mail, Play, TriangleAlert, UserCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { statusTones } from '@/theme/tokens.generated';

/** One label + colour map per contract enum (spine §3). Labels: i18n `status.<Enum>.<wire value>`. */
type ToneName = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'brand' | 'assigned';
export type ChipEnum =
  | 'BookingStatus'
  | 'PaymentStatus'
  | 'ReleaseStatus'
  | 'DocumentStatus'
  | 'AgencyCompanionStatus'
  | 'InvitationStatus'
  | 'StripeAccountStatus'
  | 'AgencyStatus'
  | 'UserStatus'
  | 'ServiceStatus'
  | 'BookingIssueStatus'
  | 'RefundStatus'
  | 'DisputeStatus'
  | 'ReviewStatus'
  | 'SupportTicketStatus';

/**
 * Tones for enums the Figma export does not cover yet (the generated `statusTones` wins when it has one).
 * Same semantic scale as the Figma ones: success = good to go, warning = needs action, danger = blocked.
 */
const CLIENT_TONES: Partial<Record<ChipEnum, Record<string, ToneName>>> = {
  ReleaseStatus: { not_eligible: 'neutral', pending: 'warning', released: 'success', failed: 'danger', reversed: 'neutral' },
  AgencyCompanionStatus: { invited: 'info', active: 'success', suspended: 'danger', inactive: 'neutral' },
  InvitationStatus: { pending: 'info', accepted: 'success', declined: 'neutral', expired: 'warning', revoked: 'neutral' },
  StripeAccountStatus: { not_started: 'neutral', pending_verification: 'warning', enabled: 'success', restricted: 'danger' },
  AgencyStatus: { pending_review: 'warning', active: 'success', rejected: 'danger', suspended: 'danger' },
  UserStatus: { active: 'success', suspended: 'danger' },
  ServiceStatus: { active: 'success', inactive: 'neutral' },
  BookingIssueStatus: { open: 'warning', under_review: 'info', resolved: 'success' },
  RefundStatus: { pending: 'warning', succeeded: 'success', failed: 'danger' },
  DisputeStatus: { needs_response: 'danger', under_review: 'info', won: 'success', lost: 'neutral' },
  ReviewStatus: { published: 'success', flagged: 'warning', hidden: 'neutral' },
  SupportTicketStatus: { open: 'warning', in_progress: 'info', resolved: 'success', closed: 'neutral' },
};

const toneClass: Record<ToneName, string> = {
  info: 'bg-status-info-bg text-status-info-fg',
  success: 'bg-status-success-bg text-status-success-fg',
  warning: 'bg-status-warning-bg text-status-warning-fg',
  danger: 'bg-status-danger-bg text-status-danger-fg',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg',
  brand: 'bg-status-brand-bg text-status-brand-fg',
  assigned: 'bg-status-assigned-bg text-status-assigned-fg',
};

export function toneFor(enumName: ChipEnum, value: string): ToneName {
  const map = (statusTones as Record<string, Record<string, ToneName> | undefined>)[enumName];
  return map?.[value] ?? CLIENT_TONES[enumName]?.[value] ?? 'neutral';
}

/** Background + text classes of an enum value's tone (calendar events reuse the chip colours). */
export function toneClassFor(enumName: ChipEnum, value: string): string {
  return toneClass[toneFor(enumName, value)];
}

/** Leading icon of a dashboard chip (G-06 / G-08: clock = waiting, check = good, mail = invited …); by value, then tone. */
const VALUE_ICON: Record<string, LucideIcon> = {
  pending: Clock, under_review: Clock, pending_verification: Clock, pending_review: Clock, needs_response: Clock,
  in_progress: Play,
  assigned: UserCheck,
  invited: Mail,
  expired: TriangleAlert, restricted: TriangleAlert, flagged: TriangleAlert,
  suspended: Ban, rejected: Ban, cancelled: Ban, declined: Ban, revoked: Ban, failed: Ban,
};
const TONE_ICON: Partial<Record<ToneName, LucideIcon>> = { success: CircleCheck, warning: Clock, danger: Ban, info: Mail, assigned: UserCheck };

export function chipIconFor(enumName: ChipEnum, value: string): LucideIcon | undefined {
  return VALUE_ICON[value] ?? TONE_ICON[toneFor(enumName, value)];
}

/** `withIcon`: the dashboard chip with a leading icon (Agency Dashboard, Phase 1C); off by default. */
export function StatusChip({ enumName, value, className, withIcon = false }: { enumName: ChipEnum; value: string; className?: string; withIcon?: boolean }) {
  const t = useTranslations('status');
  const key = `${enumName}.${value}` as Parameters<typeof t>[0];
  const Icon = withIcon ? chipIconFor(enumName, value) : undefined;
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-sm py-2xs text-sm font-medium', Icon && 'gap-xs', toneClass[toneFor(enumName, value)], className)}>
      {Icon && <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />}
      {t.has(key) ? t(key) : value}
    </span>
  );
}
