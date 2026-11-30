import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyReportType } from '@/lib/api/types';
import { addDays, etDateOf, etDateToUtcIso, formatMoney } from '@/lib/format';
import { HUDSON_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { ReportsPage, weeklyTotals } from './reports/reports-page';

/** BUG-161: the Reports KPIs and charts read the report's real columns (they showed 0 / $0.00 before). */

// Same default period as the page: the last 30 ET days.
const today = etDateOf();
const RANGE = { from: etDateToUtcIso(addDays(today, -29)), to: etDateToUtcIso(addDays(today, 1)) };
const report = (type: AgencyReportType) => agencyRepository.report(type, RANGE);

/** The StatCard holding `label` (label and value are in the same card). */
const kpi = (label: string) => screen.getByText(label).closest('div')!.parentElement!;

async function openTab(name: string) {
  const user = userEvent.setup();
  renderWithProviders(<ReportsPage />);
  await screen.findByRole('table', { name: 'Bookings report' });
  if (name !== 'Bookings') {
    await user.click(screen.getByRole('tab', { name }));
    await screen.findByRole('table', { name: `${name} report` });
  }
}

describe('BUG-161 Reports totals', () => {
  it('Services: each bar shows the service booking count (no zeros, no rows from the previous tab)', async () => {
    await signIn(HUDSON_ADMIN);
    const data = await report('services');
    expect(data.rows.length).toBeGreaterThan(0);
    await openTab('Services');
    let card: HTMLElement = screen.getByRole('heading', { name: 'Bookings by service' });
    while (!card.querySelector('ul')) card = card.parentElement!;
    const items = within(card).getAllByRole('listitem');
    expect(items).toHaveLength(Math.min(6, data.rows.length));
    data.rows.slice(0, 6).forEach((row, i) => {
      expect(items[i]).toHaveTextContent(String(row.service));
      expect(items[i]).toHaveTextContent(new RegExp(`${String(row.bookings)}$`));
    });
    expect(data.rows.some((r) => Number(r.bookings) > 0)).toBe(true);
  });

  it('Families: total bookings and repeat rate come from the families report', async () => {
    await signIn(HUDSON_ADMIN);
    const data = await report('families');
    const total = data.rows.reduce((s, r) => s + Number(r.bookings), 0);
    const repeat = Math.round((data.rows.filter((r) => Number(r.bookings) >= 2).length / data.rows.length) * 100);
    expect(total).toBeGreaterThan(0);
    await openTab('Families');
    expect(kpi('Total bookings')).toHaveTextContent(String(total));
    expect(kpi('Repeat rate')).toHaveTextContent(`${repeat}%`);
  });

  it('Payments: recorded value and refunds match the report totals', async () => {
    await signIn(HUDSON_ADMIN);
    const data = await report('payments');
    expect(Number(data.totals.amount)).toBeGreaterThan(0);
    await openTab('Payments');
    expect(kpi('Recorded booking value')).toHaveTextContent(formatMoney(Number(data.totals.amount)));
    expect(kpi('Refunds recorded')).toHaveTextContent(formatMoney(Number(data.totals.refunded)));
    expect(kpi('Avg. booking value')).toHaveTextContent(formatMoney(Math.round(Number(data.totals.amount) / data.rows.length)));
  });

  it('Reviews: count and average rating come from the reviews, not the bookings rows', async () => {
    await signIn(HUDSON_ADMIN);
    const data = await report('reviews');
    await openTab('Reviews');
    expect(kpi('Reviews received')).toHaveTextContent(String(data.rows.length));
    if (data.rows.length > 0) {
      const avg = (data.rows.reduce((s, r) => s + Number(r.agency_rating), 0) / data.rows.length).toFixed(1);
      expect(avg).not.toBe('0.0');
      expect(kpi('Average rating')).toHaveTextContent(avg);
    }
  });
});

describe('weeklyTotals', () => {
  const end = '2026-11-28T05:00:00Z';
  it('puts rows into seven 7-day windows ending at `end`, oldest first, and skips rows outside them', () => {
    const rows = [
      { at: '2026-11-27T15:00:00Z', v: 100 }, // this week
      { at: '2026-11-21T04:59:00Z', v: 50 }, // 7 days + 1 min before end → W-1
      { at: '2026-10-01T15:00:00Z', v: 25 }, // older than 7 weeks (49 days)
      { at: '2026-12-01T15:00:00Z', v: 10 }, // after end
      { at: null, v: 5 },
    ];
    expect(weeklyTotals(rows, 'at', end)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    expect(weeklyTotals(rows, 'at', end, (r) => Number(r.v))).toEqual([0, 0, 0, 0, 0, 50, 100]);
  });
});
