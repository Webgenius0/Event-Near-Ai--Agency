import { afterEach, describe, expect, it } from 'vitest';
import { addMonths, assignLanes, clipToDay, etDayOf, etMinutesOf, rangeFor, shiftDate, startOfWeek, timelineHours, visibleDays, weekdayOf } from './calendar-math';

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = ORIGINAL_TZ;
});

describe('calendar math (ET only)', () => {
  it('weeks start on Sunday; month view is 6 full weeks', () => {
    expect(weekdayOf('2026-11-17')).toBe(2); // Tuesday
    expect(startOfWeek('2026-11-17')).toBe('2026-11-15');
    const month = visibleDays('month', '2026-11-17');
    expect(month).toHaveLength(42);
    expect(month[0]).toBe('2026-11-01'); // Nov 1, 2026 is a Sunday
    expect(month.at(-1)).toBe('2026-12-12');
    expect(visibleDays('week', '2026-11-17')).toEqual(['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21']);
  });

  it('ranges are 00:00 ET in UTC, across the DST change', () => {
    expect(rangeFor('week', '2026-11-17')).toEqual({ from: '2026-11-15T05:00:00Z', to: '2026-11-22T05:00:00Z' });
    // Nov 1, 2026 starts in EDT (−4) and the range ends in EST (−5).
    expect(rangeFor('month', '2026-11-17')).toEqual({ from: '2026-11-01T04:00:00Z', to: '2026-12-13T05:00:00Z' });
    expect(rangeFor('day', '2026-11-18')).toEqual({ from: '2026-11-18T05:00:00Z', to: '2026-11-19T05:00:00Z' });
  });

  it('moves by month (from the 1st), week or day', () => {
    expect(shiftDate('month', '2026-01-31', 1)).toBe('2026-02-01');
    expect(shiftDate('month', '2026-01-15', -1)).toBe('2025-12-01');
    expect(addMonths('2026-12-05', 1)).toBe('2027-01-01');
    expect(shiftDate('week', '2026-11-17', 1)).toBe('2026-11-24');
    expect(shiftDate('day', '2026-11-30', 1)).toBe('2026-12-01');
  });

  it('cuts multi-day blocks per ET day and lays out overlapping visits in lanes', () => {
    // Mei's block Nov 29 05:00Z – Dec 2 05:00Z = three whole ET days.
    expect(clipToDay('2026-11-29T05:00:00Z', '2026-12-02T05:00:00Z', '2026-11-30')).toEqual({ start: 0, end: 1440 });
    expect(clipToDay('2026-11-29T05:00:00Z', '2026-12-02T05:00:00Z', '2026-12-02')).toBeNull();
    expect(clipToDay('2026-11-18T20:00:00Z', '2026-11-18T21:30:00Z', '2026-11-18')).toEqual({ start: 900, end: 990 });
    expect(assignLanes([{ start: 600, end: 720 }, { start: 660, end: 780 }, { start: 720, end: 800 }])).toEqual({ lanes: [0, 1, 0], count: 2 });
    expect(timelineHours([{ start: 330, end: 400 }])).toEqual({ from: 5, to: 21 });
  });

  it('gives the same ET answers whatever the browser time zone is', () => {
    const visit = '2026-11-18T20:00:00Z'; // EN-1006: Wed Nov 18, 3:00 PM ET
    for (const tz of ['America/New_York', 'Asia/Tokyo', 'Pacific/Kiritimati', 'America/Los_Angeles', 'UTC']) {
      process.env.TZ = tz;
      expect(etDayOf(visit), tz).toBe('2026-11-18');
      expect(etMinutesOf(visit), tz).toBe(15 * 60);
      expect(weekdayOf('2026-11-18'), tz).toBe(3);
      expect(rangeFor('week', '2026-11-17'), tz).toEqual({ from: '2026-11-15T05:00:00Z', to: '2026-11-22T05:00:00Z' });
    }
    process.env.TZ = 'Asia/Tokyo';
    expect(new Date(visit).getDate()).toBe(19); // proves the zone really changed: in Tokyo it is already Nov 19
  });
});
