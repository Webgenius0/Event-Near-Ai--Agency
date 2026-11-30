/**
 * Calendar math for the agency schedule (G-50–G-56). Everything works on **ET calendar dates**
 * (`YYYY-MM-DD` in America/New_York) and ET wall-clock minutes, never on the browser's time zone:
 * no `getHours()`, `getDay()` or `getDate()` on instants (NFR-07). Weeks start on Sunday (US).
 */
import { addDays, etDateOf, etDateToUtcIso, etTimeOf } from '@/lib/format';

export type CalendarView = 'month' | 'week' | 'day';
export const CALENDAR_VIEWS: readonly CalendarView[] = ['month', 'week', 'day'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDate(value: string | null | undefined): value is string {
  return !!value && DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
}

/** 0 = Sunday … 6 = Saturday, from the date string alone (noon UTC is the same calendar day everywhere). */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function startOfWeek(date: string): string {
  return addDays(date, -weekdayOf(date));
}

export function firstOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** First day of the month `months` later (1st, so a 31st never skips a month). */
export function addMonths(date: string, months: number): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** The ET dates a view shows: month = 6 full weeks (42 days, the contract's maximum range), week = 7, day = 1. */
export function visibleDays(view: CalendarView, date: string): string[] {
  const start = view === 'month' ? startOfWeek(firstOfMonth(date)) : view === 'week' ? startOfWeek(date) : date;
  const count = view === 'month' ? 42 : view === 'week' ? 7 : 1;
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** UTC instants for `GET /agency/schedule?from=&to=` — 00:00 ET of the first day to 00:00 ET after the last. */
export function rangeFor(view: CalendarView, date: string): { from: string; to: string } {
  const days = visibleDays(view, date);
  return { from: etDateToUtcIso(days[0]!), to: etDateToUtcIso(addDays(days[days.length - 1]!, 1)) };
}

/** Previous / next period. */
export function shiftDate(view: CalendarView, date: string, direction: -1 | 1): string {
  if (view === 'month') return addMonths(date, direction);
  return addDays(date, direction * (view === 'week' ? 7 : 1));
}

/** ET wall-clock minutes since 00:00 of the instant's ET day. */
export function etMinutesOf(iso: string): number {
  const [h, m] = etTimeOf(iso).split(':').map(Number) as [number, number];
  return h * 60 + m;
}

export const etDayOf = (iso: string): string => etDateOf(new Date(iso));

/**
 * The part of a range inside one ET day, as minutes [start, end) of that day (end 1440 = midnight),
 * or null when the range does not touch it. Multi-day blocks are cut per day.
 */
export function clipToDay(startsAt: string, endsAt: string, day: string): { start: number; end: number } | null {
  const dayStart = Date.parse(etDateToUtcIso(day));
  const dayEnd = Date.parse(etDateToUtcIso(addDays(day, 1)));
  const s = Math.max(Date.parse(startsAt), dayStart);
  const e = Math.min(Date.parse(endsAt), dayEnd);
  if (e <= s) return null;
  const toMinutes = (ms: number) => Math.round((ms - dayStart) / 60_000);
  // A 23 h / 25 h DST day is drawn on a 24 h axis.
  return { start: Math.min(toMinutes(s), 1440), end: Math.min(toMinutes(e), 1440) };
}

/** Groups items by the ET day they start on. */
export function groupByDay<T>(items: readonly T[], startOf: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const day = etDayOf(startOf(item));
    out.set(day, [...(out.get(day) ?? []), item]);
  }
  return out;
}

/** Greedy lanes for overlapping items on one timeline row: returns the lane of each item and the lane count. */
export function assignLanes(items: readonly { start: number; end: number }[]): { lanes: number[]; count: number } {
  const order = items.map((item, index) => ({ ...item, index })).sort((a, b) => a.start - b.start || a.end - b.end);
  const laneEnds: number[] = [];
  const lanes = new Array<number>(items.length).fill(0);
  for (const item of order) {
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.end;
    lanes[item.index] = lane;
  }
  return { lanes, count: Math.max(1, laneEnds.length) };
}

/** Hours shown on the day timeline: 7:00–21:00 ET, widened to fit anything on that day. */
export function timelineHours(spans: readonly { start: number; end: number }[], defaults = { from: 7, to: 21 }): { from: number; to: number } {
  let from = defaults.from;
  let to = defaults.to;
  for (const s of spans) {
    from = Math.min(from, Math.floor(s.start / 60));
    to = Math.max(to, Math.ceil(s.end / 60));
  }
  return { from: Math.max(0, from), to: Math.min(24, Math.max(to, from + 1)) };
}
