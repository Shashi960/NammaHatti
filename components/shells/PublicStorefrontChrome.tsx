'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLogo } from '@/components/BrandLogo';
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
    return (
      <div className="min-h-screen flex flex-col bg-[#FBF9F4] text-[#17251D]">
        <header className="bg-[#14532D] text-white px-4 py-2.5 shadow-sm">
          <div className="mx-auto max-w-7xl flex items-center justify-between">
            <Link href="/" className="flex items-center">
              <BrandLogo role="customer" showKannada size="sm" />
            </Link>
            <Link href="/" className="text-xs font-semibold text-emerald-100 hover:text-white">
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
