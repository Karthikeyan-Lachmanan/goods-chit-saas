/**
 * Calendar-date arithmetic on ISO dates ('YYYY-MM-DD'), timezone-free.
 * Due dates are calendar dates, not instants, so all math is done in UTC on
 * date-only values. Month arithmetic clamps to the end of the month and always
 * steps from the original anchor (Jan 31 -> Feb 28/29 -> Mar 31), never
 * cumulatively, so a schedule never drifts.
 */
export type IsoDate = string;
export type CalendarUnit = 'DAYS' | 'WEEKS' | 'MONTHS' | 'YEARS';

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(s: unknown): s is IsoDate {
  if (typeof s !== 'string') return false;
  const m = ISO.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

function parts(d: IsoDate): [number, number, number] {
  const m = ISO.exec(d);
  if (!m || !isIsoDate(d)) throw new Error(`Invalid date: ${d}`);
  return [+m[1]!, +m[2]!, +m[3]!];
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const fromUtc = (t: Date): IsoDate => `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;

export const daysInMonth = (year: number, month1: number) => new Date(Date.UTC(year, month1, 0)).getUTCDate();

export function addDays(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = parts(d);
  return fromUtc(new Date(Date.UTC(y, m - 1, day + n)));
}

export function addMonths(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = parts(d);
  const total = y * 12 + (m - 1) + n;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  return `${pad(ty, 4)}-${pad(tm)}-${pad(Math.min(day, daysInMonth(ty, tm)))}`;
}

export function addDuration(d: IsoDate, value: number, unit: CalendarUnit): IsoDate {
  switch (unit) {
    case 'DAYS':
      return addDays(d, value);
    case 'WEEKS':
      return addDays(d, value * 7);
    case 'MONTHS':
      return addMonths(d, value);
    case 'YEARS':
      return addMonths(d, value * 12);
  }
}

export function daysBetween(a: IsoDate, b: IsoDate): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Today's calendar date in an IANA time zone (e.g. the tenant's Asia/Kolkata). */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Prisma @db.Date <-> ISO date. */
export const toDbDate = (d: IsoDate) => new Date(`${d}T00:00:00.000Z`);
export const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);
