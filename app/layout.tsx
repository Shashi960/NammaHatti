import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Noto_Sans_Kannada } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { LocationProvider } from '@/context/LocationContext';
import { CartProvider } from '@/context/CartContext';
import { PublicStorefrontChrome } from '@/components/shells/PublicStorefrontChrome';
import { PwaClient } from '@/components/pwa/PwaClient';
import { BRAND_ASSETS, BRAND_IDENTITY } from '@/lib/brand';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const notoSansKannada = Noto_Sans_Kannada({
  subsets: ['kannada'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-kannada',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: BRAND_IDENTITY.seoTitle,
    template: '%s · NammaPete',
  },
  description: BRAND_IDENTITY.seoDescription,
  applicationName: BRAND_IDENTITY.officialName,
  manifest: '/manifest.json',
  openGraph: {
    type: 'website',
    title: BRAND_IDENTITY.seoTitle,
    description: BRAND_IDENTITY.seoDescription,
    siteName: BRAND_IDENTITY.officialName,
    images: [
      {
        url: BRAND_ASSETS.logo,
        width: 848,
        height: 785,
        alt: `${BRAND_IDENTITY.officialName} — ${BRAND_IDENTITY.displayNameKn}`,
      },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: BRAND_IDENTITY.officialName,
  },
  icons: {
    icon: [
      { url: BRAND_ASSETS.favicon },
      { url: BRAND_ASSETS.icon192, sizes: '192x192', type: 'image/png' },
      { url: BRAND_ASSETS.icon512, sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: BRAND_ASSETS.appleTouchIcon, sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#14532D',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${notoSansKannada.variable}`}>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/brand/favicon.ico" />
        <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="theme-color" content="#14532D" />
      </head>
      <body className="flex flex-col min-h-screen bg-[#FBF9F4] text-[#17251D]">
        <LanguageProvider>
          <AuthProvider>
            <LocationProvider>
              <CartProvider>
                <PwaClient />
                <PublicStorefrontChrome>{children}</PublicStorefrontChrome>
              </CartProvider>
            </LocationProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
