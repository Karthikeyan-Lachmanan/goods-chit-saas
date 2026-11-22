import { theme as antdTheme, type ThemeConfig } from 'antd';

export const BRAND = {
  primary: '#7c5cff',
  cyan: '#22d3ee',
  pink: '#f472b6',
  amber: '#fbbf24',
  emerald: '#34d399',
  bg: '#06070f',
};

const glass = 'rgba(255, 255, 255, 0.045)';
const glassBorder = 'rgba(255, 255, 255, 0.09)';
/** Popups no longer blur what is behind them, so they are nearly opaque to stay readable. */
const elevated = 'rgba(18, 18, 34, 0.97)';

export type ThemeMode = 'dark' | 'festive';

/** Default accent of the festive console when the business has no brand colour. */
export const FESTIVE_PRIMARY = '#ea580c';

/** Light, colourful theme for the business console (a crackers chit business). */
function buildFestiveTheme(primary: string): ThemeConfig {
  const card = 'rgba(255, 255, 255, 0.92)';
  const border = 'rgba(214, 92, 24, 0.18)';
  const elevatedLight = '#fffaf3';
  return {
    algorithm: antdTheme.defaultAlgorithm,
    cssVar: { key: 'gc' },
    token: {
      colorPrimary: primary,
      colorInfo: primary,
      colorSuccess: '#059669',
      colorWarning: '#ea580c',
      colorError: '#dc2626',
      colorLink: '#c2410c',
      colorBgBase: '#fff8ee',
      colorBgLayout: 'transparent',
      colorBgContainer: card,
      colorBgElevated: elevatedLight,
      colorBorder: border,
      colorBorderSecondary: 'rgba(180, 83, 9, 0.1)',
      colorText: '#2b1607',
      colorTextSecondary: 'rgba(84, 48, 22, 0.72)',
      colorTextTertiary: 'rgba(84, 48, 22, 0.5)',
      fontFamily: 'var(--font-sans), var(--font-tamil), system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: 14,
      borderRadius: 12,
      borderRadiusLG: 18,
      borderRadiusSM: 8,
      controlHeight: 38,
      controlHeightLG: 46,
      boxShadowSecondary: '0 24px 50px -16px rgba(124, 45, 18, 0.28), 0 0 0 1px rgba(214, 92, 24, 0.12)',
      motionDurationMid: '0.22s',
      motionEaseInOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
    components: {
      Layout: { siderBg: 'transparent', headerBg: 'transparent', bodyBg: 'transparent' },
      Menu: { itemBg: 'transparent', subMenuItemBg: 'transparent', itemSelectedBg: 'rgba(234, 88, 12, 0.12)', itemHoverBg: 'rgba(234, 88, 12, 0.06)', itemBorderRadius: 12, itemHeight: 44, itemMarginInline: 10, iconSize: 17 },
      Card: { colorBgContainer: 'transparent', headerBg: 'transparent' },
      Table: {
        colorBgContainer: 'transparent',
        headerBg: 'rgba(255, 159, 28, 0.13)',
        headerColor: '#7c2d12',
        rowHoverBg: 'rgba(251, 146, 60, 0.09)',
        borderColor: 'rgba(180, 83, 9, 0.1)',
        headerSplitColor: 'transparent',
        cellPaddingBlock: 14,
      },
      Modal: { contentBg: elevatedLight, headerBg: 'transparent', footerBg: 'transparent' },
      Drawer: { colorBgElevated: elevatedLight },
      Input: { activeShadow: `0 0 0 3px ${primary}26` },
      Select: { optionSelectedBg: 'rgba(234, 88, 12, 0.12)' },
      Button: { primaryShadow: `0 8px 20px -8px ${primary}aa`, defaultBg: '#fff', defaultBorderColor: border, fontWeight: 600 },
      Tag: { defaultBg: 'rgba(234, 88, 12, 0.08)' },
      Segmented: { trackBg: 'rgba(234, 88, 12, 0.08)', itemSelectedBg: '#fff' },
      Tooltip: { colorBgSpotlight: '#3b1a07' },
      Steps: { colorBgContainer: 'transparent' },
    },
  };
}

/** Dark, glass-first antd theme (or the festive light one). `primary` can be overridden by tenant branding. */
export function buildTheme(primary: string = BRAND.primary, mode: ThemeMode = 'dark'): ThemeConfig {
  if (mode === 'festive') return buildFestiveTheme(primary);
  return {
    algorithm: antdTheme.darkAlgorithm,
    cssVar: { key: 'gc' },
    token: {
      colorPrimary: primary,
      colorInfo: primary,
      colorSuccess: BRAND.emerald,
      colorWarning: BRAND.amber,
      colorError: '#fb7185',
      colorLink: BRAND.cyan,
      colorBgBase: BRAND.bg,
      colorBgLayout: 'transparent',
      colorBgContainer: glass,
      colorBgElevated: elevated,
      colorBorder: glassBorder,
      colorBorderSecondary: 'rgba(255, 255, 255, 0.06)',
      colorText: 'rgba(255, 255, 255, 0.92)',
      colorTextSecondary: 'rgba(226, 232, 255, 0.62)',
      colorTextTertiary: 'rgba(226, 232, 255, 0.42)',
      fontFamily: 'var(--font-sans), var(--font-tamil), system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: 14,
      borderRadius: 12,
      borderRadiusLG: 18,
      borderRadiusSM: 8,
      controlHeight: 38,
      controlHeightLG: 46,
      boxShadowSecondary: '0 24px 60px -12px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255,255,255,0.06)',
      motionDurationMid: '0.22s',
      motionEaseInOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
    components: {
      Layout: { siderBg: 'transparent', headerBg: 'transparent', bodyBg: 'transparent' },
      Menu: {
        itemBg: 'transparent',
        subMenuItemBg: 'transparent',
        itemSelectedBg: 'rgba(124, 92, 255, 0.16)',
        itemHoverBg: 'rgba(255, 255, 255, 0.05)',
        itemBorderRadius: 12,
        itemHeight: 44,
        itemMarginInline: 10,
        iconSize: 17,
      },
      Card: { colorBgContainer: 'transparent', headerBg: 'transparent' },
      Table: {
        colorBgContainer: 'transparent',
        headerBg: 'rgba(255, 255, 255, 0.03)',
        headerColor: 'rgba(226, 232, 255, 0.62)',
        rowHoverBg: 'rgba(124, 92, 255, 0.07)',
        borderColor: 'rgba(255, 255, 255, 0.06)',
        headerSplitColor: 'transparent',
        cellPaddingBlock: 14,
      },
      Modal: { contentBg: elevated, headerBg: 'transparent', footerBg: 'transparent' },
      Drawer: { colorBgElevated: elevated },
      Input: { activeShadow: `0 0 0 3px ${primary}33` },
      Select: { optionSelectedBg: 'rgba(124, 92, 255, 0.18)' },
      Button: {
        primaryShadow: `0 8px 24px -6px ${primary}88`,
        defaultBg: 'rgba(255,255,255,0.04)',
        defaultBorderColor: glassBorder,
        fontWeight: 600,
      },
      Tag: { defaultBg: 'rgba(255,255,255,0.06)' },
      Segmented: { trackBg: 'rgba(255,255,255,0.05)', itemSelectedBg: 'rgba(124, 92, 255, 0.28)' },
      Switch: { colorTextQuaternary: 'rgba(255,255,255,0.18)' },
      Tooltip: { colorBgSpotlight: elevated },
      Steps: { colorBgContainer: 'transparent' },
    },
  };
}
