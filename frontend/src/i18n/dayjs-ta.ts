import dayjs from 'dayjs';
import 'dayjs/locale/ta';

/**
 * dayjs ships "செப்டெம்பர்"; Tamil businesses (and their printed terms) write
 * "செப்டம்பர்". Use the common spelling everywhere dates are shown in Tamil.
 */
const ta = (dayjs as unknown as { Ls: Record<string, { months: string[]; monthsShort: string[] }> }).Ls.ta;
if (ta) {
  ta.months = ta.months.map((m) => (m === 'செப்டெம்பர்' ? 'செப்டம்பர்' : m));
  ta.monthsShort = ta.monthsShort.map((m) => (m === 'செப்டெம்பர்' ? 'செப்டம்பர்' : m));
}

export {};
