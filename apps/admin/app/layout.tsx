import type { Metadata } from 'next';
import { Outfit } from 'next/font/google';
import { SaveFeedbackProvider } from '@/components/SaveFeedback';
import { BRAND_NAME, IS_SIGNAGE, PRODUCT_NAME, PRODUCT_TAGLINE } from '@/lib/brand';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
});

export const metadata: Metadata = {
  title: `${BRAND_NAME} Admin`,
  description: IS_SIGNAGE
    ? `${PRODUCT_NAME} — ${PRODUCT_TAGLINE}`
    : 'Quadras, TVs e placar da arena',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('theme');
                  if (theme === 'dark') {
                    document.documentElement.setAttribute('data-theme', 'dark');
                  } else if (theme === 'system' || !theme) {
                    var isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                    if (isDark) {
                      document.documentElement.setAttribute('data-theme', 'dark');
                    }
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className={outfit.variable}>
        <SaveFeedbackProvider>{children}</SaveFeedbackProvider>
      </body>
    </html>
  );
}
