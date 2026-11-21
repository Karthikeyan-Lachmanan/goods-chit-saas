'use client';

import './dayjs-ta';
import enUS from 'antd/locale/en_GB';
import taIN from 'antd/locale/ta_IN';
import dayjs from 'dayjs';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { en, type Dict } from './en';
import { ta } from './ta';

import { isLocale, LOCALE_COOKIE, type Locale } from './server';

export { isLocale, LOCALE_COOKIE, type Locale };
export const LOCALES: { value: Locale; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ta', label: 'தமிழ்' },
];

const DICTS: Record<Locale, Dict> = { en, ta };
export const ANTD_LOCALES = { en: enUS, ta: taIN };

/** Set once the viewer picks a language themselves; a business default never overrides it. */
const CHOSEN_COOKIE = 'gc.locale.chosen';

/**
 * The active dictionary for code outside React (formatters, error messages).
 * Updated synchronously by the provider whenever the language changes, before
 * children re-render.
 */
let active: { locale: Locale; dict: Dict } = { locale: 'en', dict: en };
export const activeDict = () => active.dict;
export const activeLocale = () => active.locale;

function apply(locale: Locale) {
  if (active.locale === locale && dayjs.locale() === (locale === 'ta' ? 'ta' : 'en')) return;
  active = { locale, dict: DICTS[locale] };
  dayjs.locale(locale === 'ta' ? 'ta' : 'en');
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

function writeCookie(name: string, value: string) {
  try {
    document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    /* cookies unavailable: the choice lasts for this page only */
  }
}

const hasCookie = (name: string) => {
  try {
    return document.cookie.split('; ').some((c) => c.startsWith(`${name}=`));
  } catch {
    return false;
  }
};

interface I18n {
  locale: Locale;
  t: Dict;
  /** The viewer's own choice: remembered on this device. */
  setLocale: (l: Locale) => void;
  /** A business default: applied only if the viewer never chose a language. */
  suggestLocale: (l: Locale) => void;
}

const Ctx = createContext<I18n>({ locale: 'en', t: en, setLocale: () => {}, suggestLocale: () => {} });

export function I18nProvider({ initialLocale, children }: { initialLocale: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  apply(locale); // synchronous: formatters used during this render already see the new language

  const setLocale = useCallback((l: Locale) => {
    writeCookie(LOCALE_COOKIE, l);
    writeCookie(CHOSEN_COOKIE, '1');
    setLocaleState(l);
  }, []);
  const suggestLocale = useCallback((l: Locale) => {
    if (hasCookie(CHOSEN_COOKIE)) return;
    writeCookie(LOCALE_COOKIE, l);
    setLocaleState(l);
  }, []);

  const value = useMemo(() => ({ locale, t: DICTS[locale], setLocale, suggestLocale }), [locale, setLocale, suggestLocale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** `const { t } = useI18n(); t.join.title` - typed, so a missing translation fails the build. */
export const useI18n = () => useContext(Ctx);
