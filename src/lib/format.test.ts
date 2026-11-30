import { describe, expect, it } from 'vitest';
import { etDateToUtcIso, formatCsvDateTimeET, formatDateTimeET, formatList, formatMoney, splitList } from './format';

describe('formatting (domain-lexicon §1)', () => {
  it('money from cents, $ in both languages', () => {
    expect(formatMoney(8400)).toBe('$84.00');
    expect(formatMoney(123456)).toBe('$1,234.56');
  });

  it('renders instants in America/New_York with ET', () => {
    expect(formatDateTimeET('2026-11-19T19:00:00Z', 'en')).toBe('Thu, Nov 19 · 2:00 PM ET');
    expect(formatDateTimeET('2026-11-19T19:00:00Z', 'zh-Hans')).toBe('11月19日 周四 14:00（美东时间）');
  });

  it('converts ET calendar days to UTC bounds across DST', () => {
    expect(etDateToUtcIso('2026-11-17')).toBe('2026-11-17T05:00:00Z'); // EST
    expect(etDateToUtcIso('2026-07-01')).toBe('2026-07-01T04:00:00Z'); // EDT
    expect(etDateToUtcIso('2026-11-01')).toBe('2026-11-01T04:00:00Z'); // DST ends later that day
  });

  it('CSV times carry the ET offset', () => {
    expect(formatCsvDateTimeET('2026-11-20T19:00:00Z')).toBe('2026-11-20 14:00 -05:00');
  });

  it('lists use the UI-language separator (BUG-010)', () => {
    expect(formatList(['Wei Chen', 'Grace Chen'], 'en')).toBe('Wei Chen, Grace Chen');
    expect(formatList(['Wei Chen', 'Grace Chen'], 'zh-Hans')).toBe('Wei Chen、Grace Chen');
    expect(formatList(['Wei Chen'], 'zh-Hans')).toBe('Wei Chen');
    expect(formatList([], 'en')).toBe('');
  });

  it('typed lists split on every separator', () => {
    expect(splitList('10024、10025，10026, 10027,,')).toEqual(['10024', '10025', '10026', '10027']);
  });
});
