'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CustomerShell } from './CustomerShell';

const ISOLATED_PREFIXES = [
  '/customer',
  '/business',
  '/partner',
  '/admin',
  '/shop',
  '/traveller',
];

export function PublicStorefrontChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';

  if (ISOLATED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return <>{children}</>;
  }

  if (pathname === '/login' || pathname === '/register') {
    const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'WayBasket';
    return (
      <div className="min-h-screen flex flex-col bg-[#f8fafc] text-[#0f172a]">
        <header className="bg-[#0f766e] text-white px-4 py-3 shadow-sm">
          <div className="mx-auto max-w-7xl flex items-center justify-between">
            <Link href="/" className="font-black italic text-xl tracking-tight">
              {brandName}
            </Link>
            <Link href="/" className="text-xs font-semibold text-teal-100 hover:text-white">
              Back to Home
            </Link>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    );
  }

  return <CustomerShell>{children}</CustomerShell>;
}
