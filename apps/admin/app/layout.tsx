import type { Metadata } from 'next';
import { Outfit } from 'next/font/google';
import { SaveFeedbackProvider } from '@/components/SaveFeedback';
import { BRAND_NAME, IS_SIGNAGE } from '@/lib/brand';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
});

export const metadata: Metadata = {
  title: `${BRAND_NAME} Admin`,
  description: IS_SIGNAGE
    ? 'Gestão das TVs e da vitrine da loja'
    : 'Quadras, TVs e placar da arena',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className={outfit.variable}>
        <SaveFeedbackProvider>{children}</SaveFeedbackProvider>
      </body>
    </html>
  );
}
