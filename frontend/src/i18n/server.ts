/** Server-safe locale helpers (no React / client imports). */
export type Locale = 'en' | 'ta';
export const LOCALE_COOKIE = 'gc.locale';
export const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'ta';
