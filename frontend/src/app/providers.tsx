'use client';

import { AntdRegistry } from '@ant-design/nextjs-registry';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, ConfigProvider } from 'antd';
import { MotionConfig } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { ANTD_LOCALES, I18nProvider, useI18n, type Locale } from '@/i18n';
import { ApiError } from '@/services/api/client';
import { AuthProvider } from '@/services/auth/AuthProvider';
import { currentHostKind } from '@/services/tenant/host-context';
import { themeForPath } from '@/services/tenant/theme-route';
import { BRAND, buildTheme, FESTIVE_PRIMARY, type ThemeMode } from '@/theme/theme';

/** Lets a tenant's branding colour re-theme the whole app at runtime. */
const BrandColorContext = createContext<(color: string | null) => void>(() => {});
export const useSetBrandColor = () => useContext(BrandColorContext);

/**
 * Keeps the theme in step with the route: business and customer pages are festive,
 * platform pages dark (see themeForPath). <html data-theme> drives the CSS tokens.
 */
function useRouteTheme(initial: ThemeMode): ThemeMode {
  const pathname = usePathname();
  const [mode, setMode] = useState<ThemeMode>(initial);
  useLayoutEffect(() => {
    const next = themeForPath(pathname, currentHostKind() === 'platform');
    document.documentElement.dataset.theme = next;
    setMode(next);
  }, [pathname]);
  return mode;
}

/** antd follows the app language (date pickers, pagination, empty states...). */
function LocalizedConfig({ theme, children }: { theme: ReturnType<typeof buildTheme>; children: ReactNode }) {
  const { locale } = useI18n();
  return (
    <ConfigProvider theme={theme} locale={ANTD_LOCALES[locale]} componentSize="middle">
      {children}
    </ConfigProvider>
  );
}

export function Providers({ children, locale, initialTheme = 'dark' }: { children: ReactNode; locale: Locale; initialTheme?: ThemeMode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
          },
        },
      }),
  );
  const [brand, setBrand] = useState<string | null>(null);
  const mode = useRouteTheme(initialTheme);
  const theme = useMemo(() => buildTheme(brand ?? (mode === 'festive' ? FESTIVE_PRIMARY : BRAND.primary), mode), [brand, mode]);

  return (
    <AntdRegistry>
      <I18nProvider initialLocale={locale}>
      <LocalizedConfig theme={theme}>
        <App message={{ maxCount: 3 }} notification={{ placement: 'bottomRight' }}>
          <MotionConfig reducedMotion="user">
            <QueryClientProvider client={queryClient}>
              <BrandColorContext.Provider value={setBrand}>
                <AuthProvider>{children}</AuthProvider>
              </BrandColorContext.Provider>
            </QueryClientProvider>
          </MotionConfig>
        </App>
      </LocalizedConfig>
      </I18nProvider>
    </AntdRegistry>
  );
}
