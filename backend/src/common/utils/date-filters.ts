import { BadRequestException } from '@nestjs/common';
import { addDays, addMonths, IsoDate, isIsoDate } from './dates';

export interface DateFilterInput {
  from?: string;
  to?: string;
  month?: number;
  year?: number;
}

/**
 * Turns list filters (date range, month & year, or year) into a half-open
 * calendar range [gte, lt). Filters combine (AND). Returns null when no filter.
 */
export function resolveDateRange(f: DateFilterInput): { gte?: IsoDate; lt?: IsoDate } | null {
  let gte: IsoDate | undefined;
  let lt: IsoDate | undefined;
  const tighten = (a?: IsoDate, b?: IsoDate) => {
    if (a && (!gte || a > gte)) gte = a;
    if (b && (!lt || b < lt)) lt = b;
  };
  if (f.month && !f.year) throw new BadRequestException('Choose a year together with the month');
  if (f.year) {
    const y = String(f.year).padStart(4, '0');
    if (f.month) {
      const start = `${y}-${String(f.month).padStart(2, '0')}-01`;
      tighten(start, addMonths(start, 1));
    } else {
      tighten(`${y}-01-01`, `${String(f.year + 1).padStart(4, '0')}-01-01`);
    }
  }
  if (f.from) {
    if (!isIsoDate(f.from)) throw new BadRequestException('from must be a date (YYYY-MM-DD)');
    tighten(f.from, undefined);
  }
  if (f.to) {
    if (!isIsoDate(f.to)) throw new BadRequestException('to must be a date (YYYY-MM-DD)');
    tighten(undefined, addDays(f.to, 1));
  }
  return gte || lt ? { gte, lt } : null;
}

/** UTC instant at which a calendar day starts in an IANA time zone (for timestamp columns). */
export function zonedDayStart(day: IsoDate, timeZone: string): Date {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  const offsetOf = (at: Date) => {
    const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  };
  // Two passes handle a DST transition near midnight.
  let t = new Date(utcMidnight.getTime() - offsetOf(utcMidnight) * 60_000);
  t = new Date(utcMidnight.getTime() - offsetOf(t) * 60_000);
  return t;
}
