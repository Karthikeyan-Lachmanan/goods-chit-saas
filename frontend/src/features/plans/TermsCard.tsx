'use client';

import { DownOutlined, FileProtectOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { motion } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { useI18n, type Locale } from '@/i18n';
import type { PlanTermsText } from '@/types/api';

const GOLD = '#fbbf24';

/** Highlights the figures customers look for: amounts, counts, dates ("10ஆம்", "₹1,000", "2027"). */
function Highlighted({ text }: { text: string }) {
  const parts = text.split(/(₹\s?[\d,]+(?:\.\d+)?|\d+(?:ஆம்|st|nd|rd|th)?(?:[-\s]?(?:month|மாத)\w*)?)/u);
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <strong key={i} style={{ color: GOLD, fontWeight: 800 }}>{p}</strong> : <span key={i}>{p}</span>))}
    </>
  );
}

/** Lines in the viewer's language, falling back to the other language when only one was written. */
export function termsFor(terms: PlanTermsText | null | undefined, locale: Locale) {
  if (!terms) return { lines: [] as string[], lang: locale, other: null as Locale | null };
  const mine = terms[locale] ?? [];
  const otherLocale: Locale = locale === 'ta' ? 'en' : 'ta';
  const other = terms[otherLocale] ?? [];
  if (mine.length) return { lines: mine, lang: locale, other: other.length ? otherLocale : null };
  return { lines: other, lang: otherLocale, other: null };
}

/**
 * Collapsed terms for phones: a single tappable bar that expands into the full card.
 * `shared` = one bar for all plans (their terms are identical); otherwise a per-plan toggle.
 */
export function TermsToggle({ terms, shared }: { terms: PlanTermsText | null | undefined; shared?: boolean }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const count = termsFor(terms, locale).lines.length;
  if (!count) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left',
          padding: shared ? '14px 16px' : '10px 14px', borderRadius: 14,
          background: 'linear-gradient(160deg, rgba(251,191,36,0.14), rgb(var(--violet-rgb) / 0.08))', border: '1px solid rgba(251,191,36,0.4)',
        }}
      >
        <FileProtectOutlined style={{ color: GOLD, fontSize: shared ? 20 : 16 }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 700, fontSize: shared ? 15.5 : 14 }}>
            {shared ? t.tc.title : open ? t.tc.hide : t.tc.view(count)}
          </span>
          {shared && <span className="dim" style={{ display: 'block', fontSize: 12.5, marginTop: 2 }}>{t.tc.sameForAll(count)}</span>}
        </span>
        <DownOutlined style={{ fontSize: 12, transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && <div style={{ marginTop: 10 }}><TermsCard terms={terms} compact /></div>}
    </div>
  );
}

/**
 * The plan's numbered terms & conditions, styled like the business's printed
 * notice: gold banner, numbered gold badges, key figures highlighted.
 */
export function TermsCard({ terms, footer, compact }: { terms: PlanTermsText | null | undefined; footer?: ReactNode; compact?: boolean }) {
  const { t, locale } = useI18n();
  const [override, setOverride] = useState<Locale | null>(null);
  const shown = termsFor(terms, override ?? locale);
  /** The other language, when the plan has terms in both. */
  const alternate = shown.other;
  if (!shown.lines.length) return null;
  const titles: Record<Locale, string> = { en: 'Terms & conditions', ta: 'நிபந்தனைகள்' };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      aria-labelledby="plan-terms-title"
      style={{
        position: 'relative', overflow: 'hidden', borderRadius: 22,
        background: 'linear-gradient(160deg, rgba(251,191,36,0.16), rgba(244,114,182,0.08) 45%, rgb(var(--violet-rgb) / 0.10))',
        border: '1px solid rgba(251,191,36,0.45)', boxShadow: '0 20px 60px -30px rgba(251,191,36,0.55)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'center', padding: compact ? '14px 16px 4px' : '18px 16px 6px' }}>
        <div
          id="plan-terms-title"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 10, padding: compact ? '6px 20px' : '8px 26px', borderRadius: 14,
            background: 'linear-gradient(180deg, #fde68a, #f59e0b)', color: '#7c2d12', fontWeight: 800, fontSize: compact ? 17 : 21,
            boxShadow: '0 6px 18px -6px rgba(245,158,11,0.7), inset 0 1px 0 rgba(255,255,255,0.6)',
          }}
        >
          <FileProtectOutlined /> {titles[shown.lang]}
        </div>
      </div>
      {!compact && <div className="dim" style={{ textAlign: 'center', fontSize: 13 }}>{t.tc.subtitle}</div>}
      <ol style={{ listStyle: 'none', margin: 0, padding: compact ? '10px 16px 14px' : '14px 22px 18px', display: 'grid', gap: compact ? 8 : 11 }} lang={shown.lang}>
        {shown.lines.map((line, i) => (
          <motion.li
            key={`${shown.lang}-${i}`}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: Math.min(i, 10) * 0.05 }}
            style={{ display: 'grid', gridTemplateColumns: '30px 1fr', gap: 12, alignItems: 'start', fontSize: compact ? 14 : 15.5, lineHeight: 1.55 }}
          >
            <span
              aria-hidden
              style={{
                width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 13.5,
                background: 'radial-gradient(circle at 35% 30%, #fef3c7, #f59e0b 70%)', color: '#7c2d12', boxShadow: '0 2px 8px rgba(245,158,11,0.5)',
              }}
            >
              {i + 1}
            </span>
            <span><Highlighted text={line} /></span>
          </motion.li>
        ))}
      </ol>
      {(alternate || override) && (
        <div style={{ textAlign: 'center', marginTop: -6, marginBottom: footer ? 0 : 10 }}>
          <Button type="link" size="small" onClick={() => setOverride(override ? null : alternate)}>
            {override ? (locale === 'ta' ? 'தமிழில் படிக்க' : 'Read in English') : alternate === 'ta' ? 'தமிழில் படிக்க' : 'Read in English'}
          </Button>
        </div>
      )}
      {footer && <div style={{ padding: '12px 22px 18px', borderTop: '1px solid rgba(251,191,36,0.25)' }}>{footer}</div>}
    </motion.section>
  );
}
