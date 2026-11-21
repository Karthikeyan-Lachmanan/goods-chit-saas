/**
 * Money helpers. Amounts travel as decimal strings ("1234.50"); arithmetic is
 * done in integer paise so the UI never introduces floating-point errors.
 * The server remains authoritative for every stored figure.
 */
import { activeDict } from '@/i18n';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export const isMoney = (v: unknown): v is string => typeof v === 'string' && MONEY.test(v.trim());

export function toPaise(v: string | number | null | undefined): number | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (!MONEY.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

export const fromPaise = (p: number) => `${Math.floor(p / 100)}.${String(p % 100).padStart(2, '0')}`;

/** Splits a total into `count` installments, remainder on the last one. */
export function splitEvenly(total: string, count: number): string[] {
  const t = toPaise(total);
  if (t == null || count < 1) return [];
  const base = Math.floor(t / count);
  return Array.from({ length: count }, (_, i) => fromPaise(i === count - 1 ? t - base * (count - 1) : base));
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** ₹12,000 / ₹1,234.50 */
export function formatMoney(v: string | number | null | undefined, currency = 'INR'): string {
  if (v == null || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  if (currency === 'INR') return inr.format(n);
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
}

/** Localized "Monthly" / "மாதாந்திரம்". */
export const frequencyLabel = (f: string) => activeDict().common.frequency[f] ?? f;
/** Localized "month" / "மாதம்" (per-period word, e.g. "₹1,000 / month"). */
export const perFrequency = (f: string) => activeDict().common.perFrequency[f] ?? f.toLowerCase();

/** "12 months" / "12 மாதம்". */
export function durationText(value: number, unit: string) {
  const u = activeDict().common.units;
  const fn = { DAYS: u.day, WEEKS: u.week, MONTHS: u.month, YEARS: u.year }[unit];
  return fn ? fn(value) : `${value} ${unit.toLowerCase()}`;
}
