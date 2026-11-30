/**
 * Display formatting (docs/domain-lexicon.md §1). Times are ALWAYS America/New_York with an ET label;
 * money comes from integer cents and is never computed on the client.
 */
export const APP_TIME_ZONE = 'America/New_York';

export type AppLocale = 'en' | 'zh-Hans' | 'en-XA';

const intlLocale = (locale: AppLocale): string => (locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US');

export function formatMoney(amountCents: number, currency = 'USD'): string {
  // 简中 UI keeps the $ sign: `$84.00`, so both locales format as en-US.
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(amountCents / 100);
}

function parts(date: Date, locale: AppLocale, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat(intlLocale(locale), { timeZone: APP_TIME_ZONE, ...options }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

/** List separator for text joins: EN `, ` · 简中 `、` (docs/domain-lexicon.md §1). */
export function listSeparator(locale: AppLocale): string {
  return locale === 'zh-Hans' ? '、' : ', ';
}

/** EN `Wei Chen, Grace Chen` · 简中 `Wei Chen、Grace Chen`. Middle-dot joins and US address lines stay as they are. */
export function formatList(items: readonly string[], locale: AppLocale): string {
  return items.join(listSeparator(locale));
}

/** Splits a typed list on either separator (`,` / `、` / `，`), trimmed, empties dropped. */
export function splitList(text: string): string[] {
  return text.split(/[,、，]/).map((v) => v.trim()).filter(Boolean);
}

/** EN `Thu, Nov 19 · 2:00 PM ET` · 简中 `11月19日 周四 14:00（美东时间）`. */
export function formatDateTimeET(iso: string, locale: AppLocale): string {
  const date = new Date(iso);
  if (locale === 'zh-Hans') {
    const p = parts(date, locale, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return `${p.month}月${p.day}日 ${p.weekday} ${p.hour}:${p.minute}（美东时间）`;
  }
  const p = parts(date, locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
  return `${p.weekday}, ${p.month} ${p.day} · ${p.hour}:${p.minute} ${p.dayPeriod} ET`;
}

/** EN `Nov 19, 2026` · 简中 `2026年11月19日` (ET calendar date). */
export function formatDateET(iso: string, locale: AppLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: APP_TIME_ZONE, year: 'numeric', month: locale === 'zh-Hans' ? 'long' : 'short', day: 'numeric' }).format(new Date(iso));
}

/** Offset of America/New_York at `date`, in minutes (−300 EST, −240 EDT). */
export function etOffsetMinutes(date: Date): number {
  const p = parts(date, 'en', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - date.getTime()) / 60_000);
}

/** ET calendar date `YYYY-MM-DD` at 00:00 ET → UTC ISO instant (for filter[from] / filter[to]). */
export function etDateToUtcIso(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const offset = etOffsetMinutes(new Date(guess + 5 * 3_600_000));
  return new Date(guess - offset * 60_000).toISOString().replace('.000Z', 'Z');
}

/** Adds whole days to a `YYYY-MM-DD` date. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** CSV value: `2026-11-20 14:00 -05:00` (ET with offset, docs/08 CsvFile). */
export function formatCsvDateTimeET(iso: string): string {
  const date = new Date(iso);
  const p = parts(date, 'en', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const off = etOffsetMinutes(date);
  const sign = off < 0 ? '-' : '+';
  const abs = Math.abs(off);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/** CSV money: decimal USD without symbol (`84.00`). */
export function formatCsvMoney(amountCents: number): string {
  return (amountCents / 100).toFixed(2);
}

/** ET calendar date `YYYY-MM-DD` of an instant (defaults to now). */
export function etDateOf(date: Date = new Date()): string {
  const p = parts(date, 'en', { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

/** EN `2:00 PM` · 简中 `14:00` (ET wall-clock time, no label — used inside an ET-labelled group). */
export function formatTimeET(iso: string, locale: AppLocale): string {
  if (locale === 'zh-Hans') {
    const p = parts(new Date(iso), locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return `${p.hour}:${p.minute}`;
  }
  const p = parts(new Date(iso), locale, { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** EN `Thu, Nov 19` · 简中 `11月19日 周四` (ET calendar day heading). */
export function formatDayET(iso: string, locale: AppLocale): string {
  if (locale === 'zh-Hans') {
    const p = parts(new Date(iso), locale, { month: 'numeric', day: 'numeric', weekday: 'short' });
    return `${p.month}月${p.day}日 ${p.weekday}`;
  }
  const p = parts(new Date(iso), locale, { weekday: 'short', month: 'short', day: 'numeric' });
  return `${p.weekday}, ${p.month} ${p.day}`;
}

/** EN `Mar 2030` · 简中 `2030年3月` (ET month, e.g. a document expiry, G-14). */
export function formatMonthYearET(iso: string, locale: AppLocale): string {
  const p = parts(new Date(iso), locale, { year: 'numeric', month: locale === 'zh-Hans' ? 'numeric' : 'short' });
  return locale === 'zh-Hans' ? `${p.year}年${p.month}月` : `${p.month} ${p.year}`;
}

/** `+19175550149` → `(917) 555-0149` (US numbers, the contract's `^\+1[2-9]\d{9}$`); anything else unchanged. */
export function formatPhoneUS(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** ET wall-clock `YYYY-MM-DD` + `HH:MM` → UTC ISO instant (DST-aware). */
export function etLocalToUtcIso(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm, 0);
  // Two passes settle the offset on DST-change days.
  let offset = etOffsetMinutes(new Date(guess));
  offset = etOffsetMinutes(new Date(guess - offset * 60_000));
  return new Date(guess - offset * 60_000).toISOString().replace('.000Z', 'Z');
}

/** ET wall-clock `HH:MM` (24 h) of an instant — value for `<input type="time">`. */
export function etTimeOf(iso: string): string {
  const p = parts(new Date(iso), 'en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.hour}:${p.minute}`;
}

/** EN `2 h 30 min` · 简中 `2小时30分钟` (visit length). */
export function formatDuration(minutes: number, locale: AppLocale): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (locale === 'zh-Hans') return `${h ? `${h}小时` : ''}${m ? `${m}分钟` : ''}`;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** Elapsed time, rounded down: EN `48 min` / `5 h` / `3 d` · 简中 `48分钟` / `5小时` / `3天`. */
export function formatElapsed(minutes: number, locale: AppLocale): string {
  const m = Math.max(0, Math.floor(minutes));
  const zh = locale === 'zh-Hans';
  if (m < 60) return zh ? `${m}分钟` : `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return zh ? `${h}小时` : `${h} h`;
  const d = Math.floor(h / 24);
  return zh ? `${d}天` : `${d} d`;
}
