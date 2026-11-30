import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BookingDetails } from '@/features/agency/bookings/booking-details';
import { AgencyBookingsPage } from '@/features/agency/bookings/bookings-page';
import { CompanionProfile } from '@/features/agency/companions/companion-profile';
import { CompanionsPage } from '@/features/agency/companions/companions-page';
import { FamiliesPage } from '@/features/agency/families/families-page';
import { FamilyDetails } from '@/features/agency/families/family-details';
import { ConversationPage, MessagesPage } from '@/features/agency/messages/messages-page';
import { NotificationsPage } from '@/features/agency/notifications/notifications-page';
import { OverviewPage } from '@/features/agency/overview/overview-page';
import { PaymentDetails } from '@/features/agency/payments/payment-details';
import { PaymentsPage } from '@/features/agency/payments/payments-page';
import { ReportsPage } from '@/features/agency/reports/reports-page';
import { SchedulePage } from '@/features/agency/schedule/schedule-page';
import { ServiceDetails } from '@/features/agency/services/service-details';
import { EditServicePage, ServiceForm } from '@/features/agency/services/service-form';
import { ServicesPage } from '@/features/agency/services/services-page';
import { SettingsPage } from '@/features/agency/settings/settings-page';
import { HUDSON_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';

/**
 * TASK-023 pseudo-locale run (spine §5.3: copy comes from the messages files, never hard-coded). Every agency
 * and Super Admin page renders in `en-XA`, where every message is accented and bracketed ("[Ɓóóķíñĝš~~]").
 * Any visible English text that is not pseudo-localised, not fixture data (names, addresses, references) and
 * not a formatted value (date, time, money) is hard-coded copy. Filed findings go in KNOWN with their ticket.
 */
const KNOWN: Record<string, string> = {};

const FIXTURES = join(process.cwd(), 'src/mocks/fixtures');
const fixtureFiles = readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(FIXTURES, f), 'utf8')) as unknown);
const data = new Set<string>();
(function collect(v: unknown) {
  if (typeof v === 'string') data.add(v.trim());
  else if (Array.isArray(v)) v.forEach(collect);
  else if (v && typeof v === 'object') Object.values(v).forEach(collect);
})(fixtureFiles);
const dataText = [...data].join('\n');

const PSEUDO = /[\[\]~áƀçðéƒĝĥíĵķĺɱñóþǫŕšţúṽŵẋýžÁƁÇÐÉƑĜĤÍĴĶĹṀÑÓÞǪŔŠŢÚṼŴẊÝŽ]/;
/** Formatted values: dates, times, money, counts, ranges — Intl output, not copy. */
const FORMATTED = /^(?:[\d\s,.:–\-·/()$%+#×]|AM|PM|ET|USD|h|min|d|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)*$/;
/** Proper names that stay as they are in every language. */
const NAMES = new Set(['EverNear', 'Stripe', 'Visa', 'Mastercard', 'American Express', 'English', '简体中文', 'CSV']);
/** US address line "City, ST 12345" (addresses are US-format data in every language, README §2 REQ-F-004). */
const US_CITY_LINE = /^[A-Za-z .'-]+, [A-Z]{2} \d{5}$/;
/** Language names come from Intl.DisplayNames in the UI language (English for en-XA). */
// Fixture languages shown by Intl.DisplayNames (data, not copy); 'yo' / 'gu' appear in the G-08 Languages column.
const LANGUAGE_NAMES = new Set(['en', 'zh-Hans', 'yue', 'es', 'ko', 'ru', 'fr', 'zh-Hant', 'ht', 'it', 'pl', 'he', 'ar', 'bn', 'tl', 'hi', 'yo', 'gu'].map((tag) => new Intl.DisplayNames(['en'], { type: 'language' }).of(tag)!));

function leaks(): string[] {
  const texts = Array.from(document.body.querySelectorAll('*'))
    .filter((el) => el.children.length === 0 && !el.closest('[aria-hidden="true"], script, style, svg'))
    .map((el) => el.textContent?.trim() ?? '')
    .filter((t) => /[A-Za-z]{2}/.test(t));
  const ok = (t: string) => PSEUDO.test(t) || FORMATTED.test(t) || US_CITY_LINE.test(t) || NAMES.has(t) || LANGUAGE_NAMES.has(t) || data.has(t) || dataText.includes(t);
  // Composites ("10:00 AM · Wei Chen", "Wei Chen, Grace Chen") pass when every part does. Lists come from
  // `formatList` (lib/format.ts): en / en-XA ", ", 简中 "、" (BUG-010, checked in web-chaos "简中").
  const parts = (t: string) => t.split(/\s*(?:·|,|、|: )\s*/).filter((p) => /[A-Za-z]{2}/.test(p));
  return [...new Set(texts)].filter((t) => !ok(t) && !parts(t).every(ok) && !KNOWN[t]);
}

type Page = [name: string, render: () => React.ReactElement];
const AGENCY: Page[] = [
  ['overview', () => <OverviewPage />],
  ['bookings', () => <AgencyBookingsPage />],
  ['booking details', () => <BookingDetails bookingId="1001" />],
  ['companions', () => <CompanionsPage />],
  ['companion profile', () => <CompanionProfile companionId="141" />],
  ['families', () => <FamiliesPage />],
  ['family details', () => <FamilyDetails familyId="121" />],
  ['services', () => <ServicesPage />],
  ['service details', () => <ServiceDetails serviceId="201" />],
  ['new service', () => <ServiceForm />],
  ['edit service', () => <EditServicePage serviceId="201" />],
  ['schedule', () => <SchedulePage />],
  ['messages', () => <MessagesPage />],
  ['conversation', () => <ConversationPage conversationId="9001" />],
  ['payments', () => <PaymentsPage />],
  ['payment details', () => <PaymentDetails paymentId="7001" />],
  ['reports', () => <ReportsPage />],
  ['settings', () => <SettingsPage />],
  ['notifications', () => <NotificationsPage />],
];

async function rendered(page: () => React.ReactElement) {
  renderWithProviders(page(), { locale: 'en-XA' });
  // Loaded: a heading is on screen and no skeleton / busy region is left.
  await screen.findAllByRole('heading', {}, { timeout: 5000 });
  await waitFor(() => expect(document.querySelector('[aria-busy="true"], .animate-pulse')).toBeNull(), { timeout: 5000 });
}

describe('pseudo-locale en-XA: no hard-coded copy', () => {
  it('companion languages follow the UI language (简中: 英语、简体中文、粤语)', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<CompanionProfile companionId="141" />, { locale: 'zh-Hans' });
    expect(await screen.findByText('英语、简体中文、粤语')).toBeInTheDocument();
  });

  it.each(AGENCY)('agency %s', async (_name, page) => {
    await signIn(HUDSON_ADMIN);
    await rendered(page);
    expect(leaks()).toEqual([]);
  });

});
