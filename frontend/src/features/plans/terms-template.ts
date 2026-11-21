import dayjs from 'dayjs';
import '@/i18n/dayjs-ta';
import type { PlanTermsText } from '@/types/api';
import { formatMoney, fromPaise } from '@/utils/money';

export interface TermsInput {
  months: number;
  /** Day of the month the EMI is due (1-28). */
  dueDay: number;
  emi: string;
  /** 'YYYY-MM' of the first EMI. */
  fromMonth: string;
  bonusType: 'EMI_COUNT' | 'PERCENTAGE';
  bonusValue: number | null;
  /** Bonus in paise (already computed by the builder). */
  bonusPaise: number | null;
  /** Wording for the goods ("crackers" for a cracker chit). */
  goods?: GoodsWord;
}

const ordinal = (n: number) => {
  const s = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  return `${n}${s}`;
};
const fmtNum = (n: number) => String(Math.round(n * 100) / 100);

/** Goods wording: Tamil needs the object (accusative) form after "choose". */
export interface GoodsWord { en: string; ta: string; taObject: string; enChit: string; taChit: string }
const GOODS: GoodsWord = { en: 'goods', ta: 'பொருட்கள்', taObject: 'பொருட்களை', enChit: 'chit', taChit: 'சீட்டு' };
const CRACKERS: GoodsWord = { en: 'crackers', ta: 'பட்டாசுகள்', taObject: 'பட்டாசுகளை', enChit: 'cracker chit', taChit: 'பட்டாசு சீட்டு' };

/** Cracker chits say "crackers / பட்டாசுகள்"; anything else says "goods / பொருட்கள்". */
export function goodsWordFor(...hints: (string | null | undefined)[]): GoodsWord {
  const text = hints.filter(Boolean).join(' ').toLowerCase();
  return /cracker|பட்டாசு/.test(text) ? CRACKERS : GOODS;
}

/**
 * Standard chit terms in English and Tamil, built from the plan's own figures
 * (same structure as the business's printed terms). Staff can edit every line.
 *
 * Goods are chosen in the month after the last EMI, and free delivery runs to
 * that month's real last day (e.g. 30 September, never 31).
 */
export function standardTerms(i: TermsInput): PlanTermsText {
  const goods = i.goods ?? GOODS;
  const choose = dayjs(`${i.fromMonth}-01`).add(i.months, 'month');
  const lastDay = choose.endOf('month');
  const emi = formatMoney(i.emi);
  const bonus = i.bonusPaise != null ? formatMoney(fromPaise(i.bonusPaise)) : null;
  const k = i.bonusValue ?? 0;

  const en: string[] = [
    `This ${goods.enChit} is a ${i.months}-month installment plan.`,
    `Pay your EMI (${emi}) on or before the ${ordinal(i.dueDay)} of every month.`,
    `You can choose your preferred ${goods.en} in ${choose.locale('en').format('MMMM YYYY')}.`,
    `Free parcel delivery is available only until ${lastDay.locale('en').format('D MMMM YYYY')}.`,
    `If you stop paying midway, you will receive ${goods.en} only equal to the amount paid. No free bonus will be given.`,
  ];
  const ta: string[] = [
    `இந்த ${goods.taChit} ${i.months} மாத தவணை திட்டம்.`,
    `ஒவ்வொரு மாதமும் ${i.dueDay}ஆம் தேதிக்குள் பணம் (${emi}) செலுத்த வேண்டும்.`,
    `${choose.locale('ta').format('MMMM YYYY')}ல் விருப்பமான ${goods.taObject} தேர்வு செய்யலாம்.`,
    `${lastDay.locale('ta').format('MMMM')} ${lastDay.date()}ஆம் தேதி வரை மட்டுமே பார்சல் இலவசமாக டெலிவரி செய்யப்படும்.`,
    `தவணை நடுவில் நிறுத்தினால் செலுத்திய தொகைக்கு இணையான ${goods.ta} மட்டுமே வழங்கப்படும். இலவச போனஸ் கிடையாது.`,
  ];
  if (k > 0 && bonus) {
    if (i.bonusType === 'EMI_COUNT') {
      en.push(`Pay all ${i.months} EMIs and ${fmtNum(k) === '1' ? "1 month's EMI" : `${fmtNum(k)} months' EMIs`} (${bonus}) is completely free.`);
      ta.push(`${i.months} மாத தவணை செலுத்தினால் ${fmtNum(k)} மாத தவணை (${bonus}) முற்றிலும் இலவசம்.`);
    } else {
      en.push(`Pay all ${i.months} EMIs and get a ${fmtNum(k)}% bonus (${bonus}) free.`);
      ta.push(`${i.months} மாத தவணை செலுத்தினால் ${fmtNum(k)}% போனஸ் (${bonus}) இலவசம்.`);
    }
  }
  return { en, ta };
}
