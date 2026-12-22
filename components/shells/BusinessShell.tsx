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
  PlusCircle,
  Pencil,
  Settings,
  Bell,
  HelpCircle,
  LogOut,
  Menu,
  X,
  Building2,
  IndianRupee,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { RoleSwitcher } from './RoleSwitcher';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';
import { useLanguage } from '@/context/LanguageContext';

const BUSINESS_NAV = [
  { label: 'Dashboard', href: '/business/dashboard', icon: LayoutDashboard },
  { label: 'My Stores', href: '/business/stores', icon: Building2, exact: true },
  { label: 'Add New Store', href: '/business/stores/new', icon: PlusCircle },
  { label: 'Store Details', href: '/business/shop-details', icon: Store },
  { label: 'Edit Store', href: '/business/stores/edit', icon: Pencil },
  { label: 'Products', href: '/business/products', icon: Package },
  { label: 'Inventory', href: '/business/inventory', icon: Boxes },
  { label: 'Orders', href: '/business/orders', icon: ClipboardList },
  { label: 'Requests', href: '/business/requests', icon: Package },
  { label: 'Finances', href: '/business/finances', icon: IndianRupee },
  { label: 'Settings', href: '/business/settings', icon: Settings },
  { label: 'Notifications', href: '/business/notifications', icon: Bell },
  { label: 'Support', href: '/business/support', icon: HelpCircle },
];

export function BusinessShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { stores, selectedStore, selectedStoreId, setSelectedStoreId } = useBusinessStore();
  const { t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'WayBasket';
  const verificationStatus = selectedStore?.verificationStatus;

  const isNavActive = (href: string, exact?: boolean) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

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

            {stores.length > 0 && (
              <div className="hidden sm:flex items-center gap-2 border-l border-slate-700 pl-3 min-w-0">
                <Store className="h-3.5 w-3.5 text-teal-400 shrink-0" />
                <select
                  aria-label="Active Store Switcher"
                  data-testid="store-switcher"
                  value={selectedStoreId}
                  onChange={(e) => setSelectedStoreId(e.target.value)}
                  className="max-w-[230px] rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white focus:border-teal-400 focus:outline-none"
                >
                  {stores.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.businessName} ({s.verificationStatus})
                    </option>
                  ))}
                </select>
                <Link
                  href="/business/stores"
                  className="text-[11px] font-semibold text-teal-300 hover:text-white shrink-0"
                >
                  All ({stores.length})
                </Link>
              </div>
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
              <span>{t('nav.signOut', 'Sign Out')}</span>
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

        {/* Mobile store switcher bar */}
        {stores.length > 0 && (
          <div className="sm:hidden border-t border-slate-800 bg-slate-950/60 px-4 py-2 flex items-center justify-between gap-2">
            <select
              aria-label="Mobile Active Store Switcher"
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              {stores.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.businessName} ({s.verificationStatus})
                </option>
              ))}
            </select>
            <Link
              href="/business/stores/new"
              className="rounded-lg bg-[#0f766e] px-2.5 py-1.5 text-[11px] font-bold text-white shrink-0"
            >
              + Store
            </Link>
          </div>
        )}

        {verificationStatus && verificationStatus !== 'VERIFIED' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center font-medium">
            Selected store ({selectedStore?.businessName}) status:{' '}
            <strong>{verificationStatus}</strong>. Public listings and customer orders for this store
            remain disabled until an admin approves it.
          </div>
        )}
      </header>

      <div className="flex-1 mx-auto w-full max-w-7xl flex flex-col md:flex-row">
        <aside
          aria-label="Business navigation"
          className="hidden md:block w-60 shrink-0 border-r border-slate-200 bg-white p-4 space-y-1"
        >
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Merchant Workspace
          </p>
          {BUSINESS_NAV.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href, item.exact);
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

        {mobileOpen && (
          <div className="md:hidden border-b border-slate-200 bg-white px-4 py-3 space-y-1">
            {BUSINESS_NAV.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold ${
                    active ? 'bg-teal-50 text-[#0f766e] font-bold' : 'text-slate-700'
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
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-rose-600"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
