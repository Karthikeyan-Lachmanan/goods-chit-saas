import type { Metadata, Viewport } from 'next';
import { Noto_Sans_Tamil, Plus_Jakarta_Sans } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import { AuroraBackground } from '@/components/layouts/AuroraBackground';
import './globals.css';
import { isLocale, LOCALE_COOKIE } from '@/i18n/server';
import { Providers } from './providers';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap', weight: ['400', '500', '600', '700', '800'] });
/** Tamil glyphs fall through to Noto Sans Tamil (Latin text keeps Plus Jakarta Sans). */
const tamil = Noto_Sans_Tamil({ subsets: ['tamil'], variable: '--font-tamil', display: 'swap', weight: ['400', '500', '600', '700', '800'] });

export const metadata: Metadata = {
  title: { default: process.env.NEXT_PUBLIC_PLATFORM_NAME ?? 'GoodsChit', template: `%s · ${process.env.NEXT_PUBLIC_PLATFORM_NAME ?? 'GoodsChit'}` },
  description: 'Goods-based subscription and chit scheme management for modern businesses.',
};

export const viewport: Viewport = { themeColor: '#06070f', colorScheme: 'dark' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The viewer's language (cookie) renders on the server, so there is no flash of English.
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : 'en';
  const theme = (await headers()).get('x-gc-theme') === 'festive' ? 'festive' : 'dark';
  return (
    // data-theme changes on the client when moving in and out of the console.
    <html lang={locale} data-theme={theme} suppressHydrationWarning className={`${sans.variable} ${tamil.variable}`}>
      <body>
        <AuroraBackground />
        <Providers locale={locale} initialTheme={theme}>
          <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh' }}>{children}</div>
        </Providers>
      </body>
    </html>
  );
}
