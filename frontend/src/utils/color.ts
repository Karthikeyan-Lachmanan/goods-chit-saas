/**
 * A translucent version of a colour. Works for hex values and CSS variables alike
 * (theme accents are variables, so the old `${hex}33` suffix trick no longer applies).
 */
export const alpha = (c: string, a: number) => `color-mix(in srgb, ${c} ${Math.round(a * 1000) / 10}%, transparent)`;
