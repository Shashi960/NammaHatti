'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Compass,
  Navigation,
  Truck,
  History,
  IndianRupee,
  ShieldCheck,
  User,
  HelpCircle,
  Bell,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RoleSwitcher } from './RoleSwitcher';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';

const PARTNER_FULL_NAV = [
  { label: 'Home', href: '/partner/home', icon: Home },
  { label: 'Available Routes', href: '/partner/routes', icon: Compass },
  { label: 'My Trips', href: '/partner/trips', icon: Navigation },
  { label: 'Recurring Schedules', href: '/partner/schedules', icon: History },
  { label: 'Active Deliveries', href: '/partner/deliveries', icon: Truck },
  { label: 'Delivery History', href: '/partner/history', icon: History },
  { label: 'Earnings', href: '/partner/earnings', icon: IndianRupee },
  { label: 'Verification', href: '/partner/verification', icon: ShieldCheck },
  { label: 'Notifications', href: '/notifications', icon: Bell },
  { label: 'Profile', href: '/partner/profile', icon: User },
  { label: 'Support', href: '/partner/support', icon: HelpCircle },
];

const PARTNER_PENDING_NAV = [
  { label: 'Application & Status', href: '/partner/verification', icon: ShieldCheck },
  { label: 'Status Overview', href: '/partner/home', icon: Home },
  { label: 'Notifications', href: '/notifications', icon: Bell },
  { label: 'Profile', href: '/partner/profile', icon: User },
  { label: 'Support', href: '/partner/support', icon: HelpCircle },
];

export function PartnerShell({
  children,
  kycStatus,
  localitySummary,
}: {
  children: React.ReactNode;
  kycStatus?: string;
  localitySummary?: string;
}) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'WayBasket';
  const isApproved = kycStatus === 'VERIFIED';
  const navItems = isApproved ? PARTNER_FULL_NAV : PARTNER_PENDING_NAV;
  const mobileBottomItems = isApproved
    ? [
        PARTNER_FULL_NAV[0],
        PARTNER_FULL_NAV[1],
        PARTNER_FULL_NAV[2],
        PARTNER_FULL_NAV[3],
        PARTNER_FULL_NAV[5],
      ]
    : PARTNER_PENDING_NAV.slice(0, 5);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900" data-shell="partner">
      <header className="sticky top-0 z-40 bg-[#0f172a] text-white border-b border-slate-800 shadow-sm">
        <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/partner/home" className="flex items-center gap-2 shrink-0">
              <span className="text-lg font-black italic tracking-tight text-white">
                {brandName}
              </span>
              <span className="rounded-full bg-[#ea580c] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                Partner
              </span>
            </Link>
            {localitySummary && (
              <span className="hidden sm:inline truncate text-xs text-slate-300 border-l border-slate-700 pl-3">
                Locality: {localitySummary}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <LanguageSwitcher compact />
            <RoleSwitcher compact />
            <span className="hidden md:inline text-xs text-slate-300">{user?.name}</span>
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
              aria-label="Toggle Partner Menu"
              className="md:hidden p-1.5 rounded-lg hover:bg-white/10"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {kycStatus !== 'VERIFIED' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center font-medium">
            KYC verification is required before accepting customer orders. Current status: <strong>{kycStatus || 'PENDING'}</strong>.{' '}
            <Link href="/partner/verification" className="underline font-bold">
              Complete Verification →
            </Link>
          </div>
        )}
      </header>

      <div className="flex-1 mx-auto w-full max-w-7xl flex flex-col md:flex-row">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Partner navigation"
          className="hidden md:block w-60 shrink-0 border-r border-slate-200 bg-white p-4 space-y-1"
        >
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Commuter Portal
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-orange-50 text-[#ea580c] font-bold'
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
            aria-label="Mobile partner drawer"
            className="md:hidden bg-white border-b border-slate-200 p-3 grid grid-cols-2 gap-2 text-xs"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-lg p-2.5 font-semibold ${
                    active ? 'bg-orange-50 text-[#ea580c]' : 'bg-slate-50 text-slate-700'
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

      {/* Mobile-First Partner Bottom Navigation */}
      <nav
        aria-label="Mobile partner bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 py-1.5 shadow-lg"
      >
        <div className="flex items-center justify-around">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center flex-1 py-1 text-[10px] ${
                  active ? 'text-[#ea580c] font-bold' : 'text-slate-500'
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
