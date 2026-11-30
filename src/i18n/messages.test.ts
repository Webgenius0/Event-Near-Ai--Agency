import { describe, expect, it } from 'vitest';
import {
  AGENCY_COMPANION_STATUS_VALUES,
  AGENCY_STATUS_VALUES,
  BOOKING_ISSUE_CATEGORY_VALUES,
  BOOKING_ISSUE_STATUS_VALUES,
  BOOKING_STATUS_VALUES,
  COMPANION_PREFERENCE_VALUES,
  CONFLICT_KIND_VALUES,
  DOCUMENT_STATUS_VALUES,
  INVITATION_STATUS_VALUES,
  PAYMENT_STATUS_VALUES,
  RELATIONSHIP_VALUES,
  RELEASE_STATUS_VALUES,
  SERVICE_CATEGORY_VALUES,
  SERVICE_STATUS_VALUES,
  STRIPE_ACCOUNT_STATUS_VALUES,
  USER_STATUS_VALUES,
} from '@/types/api.generated';
import en from './en.json';
import { pseudoString } from './pseudo';
import zhHans from './zh-Hans.json';

type Tree = { [k: string]: string | Tree };
const keys = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

describe('messages', () => {
  it('EN and 简中 have the same keys and placeholders', () => {
    expect(keys(zhHans).sort()).toEqual(keys(en).sort());
    const flat = (tree: Tree) => Object.fromEntries(keys(tree).map((k) => [k, k.split('.').reduce<string | Tree>((n, p) => (n as Tree)[p]!, tree) as string]));
    const e = flat(en);
    const z = flat(zhHans);
    for (const k of Object.keys(e)) expect(placeholders(z[k]!), k).toEqual(placeholders(e[k]!));
  });

  it('has a label for every status wire value', () => {
    expect(Object.keys(en.status.BookingStatus).sort()).toEqual([...BOOKING_STATUS_VALUES].sort());
    expect(Object.keys(en.status.PaymentStatus).sort()).toEqual([...PAYMENT_STATUS_VALUES].sort());
    expect(Object.keys(en.status.ReleaseStatus).sort()).toEqual([...RELEASE_STATUS_VALUES].sort());
    expect(Object.keys(en.status.DocumentStatus).sort()).toEqual([...DOCUMENT_STATUS_VALUES].sort());
    expect(Object.keys(en.status.AgencyCompanionStatus).sort()).toEqual([...AGENCY_COMPANION_STATUS_VALUES].sort());
    expect(Object.keys(en.status.InvitationStatus).sort()).toEqual([...INVITATION_STATUS_VALUES].sort());
    expect(Object.keys(en.status.StripeAccountStatus).sort()).toEqual([...STRIPE_ACCOUNT_STATUS_VALUES].sort());
    expect(Object.keys(en.status.AgencyStatus).sort()).toEqual([...AGENCY_STATUS_VALUES].sort());
    expect(Object.keys(en.status.UserStatus).sort()).toEqual([...USER_STATUS_VALUES].sort());
    expect(Object.keys(en.status.Relationship).sort()).toEqual([...RELATIONSHIP_VALUES].sort());
    expect(Object.keys(en.status.ServiceStatus).sort()).toEqual([...SERVICE_STATUS_VALUES].sort());
    expect(Object.keys(en.status.ServiceCategory).sort()).toEqual([...SERVICE_CATEGORY_VALUES].sort());
    expect(Object.keys(en.status.ConflictKind).sort()).toEqual([...CONFLICT_KIND_VALUES].sort());
    expect(Object.keys(en.status.CompanionPreference).sort()).toEqual([...COMPANION_PREFERENCE_VALUES].sort());
    expect(Object.keys(en.status.BookingIssueStatus).sort()).toEqual([...BOOKING_ISSUE_STATUS_VALUES].sort());
    expect(Object.keys(en.status.BookingIssueCategory).sort()).toEqual([...BOOKING_ISSUE_CATEGORY_VALUES].sort());
    expect(Object.keys(en.agency.booking.statusHelp).sort()).toEqual([...BOOKING_STATUS_VALUES].sort());
    expect(Object.keys(en.agency.booking.releaseHelp).sort()).toEqual([...RELEASE_STATUS_VALUES].sort());
  });

  it('contains no dummy copy', () => {
    const values = [...keys(en).map((k) => k.split('.').reduce<string | Tree>((n, p) => (n as Tree)[p]!, en)), ...keys(zhHans).map((k) => k.split('.').reduce<string | Tree>((n, p) => (n as Tree)[p]!, zhHans))].map((v) => String(v).toLowerCase());
    for (const banned of ['lorem', 'item 1', 'card title', 'no data found', 'click here']) expect(values.some((v) => v.includes(banned)), banned).toBe(false);
    for (const exact of ['submit', 'ok', '暂无数据']) expect(values).not.toContain(exact);
  });

  it('pseudo-locale accents text, pads it and keeps placeholders', () => {
    const out = pseudoString('Page {page} of {lastPage}');
    expect(out).toMatch(/^\[Þáĝé \{page\} óƒ \{lastPage\}~+\]$/);
  });
});
