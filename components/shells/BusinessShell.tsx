'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  Boxes,
  Store,
  Settings,
  Bell,
  HelpCircle,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RoleSwitcher } from './RoleSwitcher';

const BUSINESS_NAV = [
  { label: 'Dashboard', href: '/business/dashboard', icon: LayoutDashboard },
  { label: 'Orders', href: '/business/orders', icon: ClipboardList },
  { label: 'Products', href: '/business/products', icon: Package },
  { label: 'Inventory', href: '/business/inventory', icon: Boxes },
  { label: 'Shop Details', href: '/business/shop-details', icon: Store },
  { label: 'Settings', href: '/business/settings', icon: Settings },
  { label: 'Notifications', href: '/business/notifications', icon: Bell },
  { label: 'Support', href: '/business/support', icon: HelpCircle },
];

export function BusinessShell({
  children,
  shopName,
  verificationStatus,
}: {
  children: React.ReactNode;
  shopName?: string;
  verificationStatus?: string;
}) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'WayBasket';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900" data-shell="business">
      <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800 shadow-sm">
        <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/business/dashboard" className="flex items-center gap-2 shrink-0">
              <span className="text-lg font-black italic tracking-tight text-white">
                {brandName}
              </span>
              <span className="rounded-full bg-[#0f766e] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                Business
              </span>
            </Link>
            {shopName && (
              <span className="hidden sm:inline truncate text-xs text-slate-300 border-l border-slate-700 pl-3">
                {shopName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <RoleSwitcher compact />
            <span className="hidden md:inline text-xs text-slate-300">
              {user?.name}
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="hidden md:inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600/80 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((p) => !p)}
              aria-label="Toggle Business Menu"
              className="md:hidden p-1.5 rounded-lg hover:bg-white/10"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {verificationStatus && verificationStatus !== 'VERIFIED' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center font-medium">
            Store verification status: <strong>{verificationStatus}</strong>. Public listings and customer orders remain disabled until an admin approves your shop.
          </div>
        )}
      </header>

      <div className="flex-1 mx-auto w-full max-w-7xl flex flex-col md:flex-row">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Business navigation"
          className="hidden md:block w-60 shrink-0 border-r border-slate-200 bg-white p-4 space-y-1"
        >
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Merchant Workspace
          </p>
          {BUSINESS_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-teal-50 text-[#0f766e] font-bold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <nav
            aria-label="Mobile business menu"
            className="md:hidden bg-white border-b border-slate-200 p-3 grid grid-cols-2 gap-2 text-xs"
          >
            {BUSINESS_NAV.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-lg p-2.5 font-semibold ${
                    active ? 'bg-teal-50 text-[#0f766e]' : 'bg-slate-50 text-slate-700'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => void logout()}
              className="col-span-2 rounded-lg bg-rose-50 text-rose-700 font-bold py-2"
            >
              Sign Out
            </button>
          </nav>
        )}

        <main className="flex-1 min-w-0 pb-20 md:pb-8">{children}</main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile business bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 py-1.5 shadow-lg"
      >
        <div className="flex items-center justify-around">
          {BUSINESS_NAV.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center flex-1 py-1 text-[10px] ${
                  active ? 'text-[#0f766e] font-bold' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="mt-0.5 truncate max-w-[60px]">{item.label.split(' ')[0]}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
