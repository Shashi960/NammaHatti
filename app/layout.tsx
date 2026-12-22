import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { LocationProvider } from '@/context/LocationContext';
import { CartProvider } from '@/context/CartContext';
import { PublicStorefrontChrome } from '@/components/shells/PublicStorefrontChrome';
import { PwaClient } from '@/components/pwa/PwaClient';

export const metadata: Metadata = {
  title: 'WayBasket · Local Shops. Smarter Routes.',
  description:
    'Discover local shops, browse real store inventory, and get orders delivered seamlessly through verified commuter route pooling.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'WayBasket',
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0f766e',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="theme-color" content="#0f766e" />
      </head>
      <body className="flex flex-col min-h-screen bg-[#f8fafc] text-[#0f172a]">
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
