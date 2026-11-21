'use client';

import { AntdRegistry } from '@ant-design/nextjs-registry';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, ConfigProvider } from 'antd';
import { MotionConfig } from 'framer-motion';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { ANTD_LOCALES, I18nProvider, useI18n, type Locale } from '@/i18n';
import { ApiError } from '@/services/api/client';
import { AuthProvider } from '@/services/auth/AuthProvider';
import { BRAND, buildTheme } from '@/theme/theme';

/** Lets a tenant's branding colour re-theme the whole app at runtime. */
const BrandColorContext = createContext<(color: string | null) => void>(() => {});
export const useSetBrandColor = () => useContext(BrandColorContext);

/** antd follows the app language (date pickers, pagination, empty states...). */
function LocalizedConfig({ theme, children }: { theme: ReturnType<typeof buildTheme>; children: ReactNode }) {
  const { locale } = useI18n();
  return (
    <ConfigProvider theme={theme} locale={ANTD_LOCALES[locale]} componentSize="middle">
      {children}
    </ConfigProvider>
  );
}

export function Providers({ children, locale }: { children: ReactNode; locale: Locale }) {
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
  const theme = useMemo(() => buildTheme(brand ?? BRAND.primary), [brand]);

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
