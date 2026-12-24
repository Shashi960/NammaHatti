'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Store,
  Users,
  ShieldCheck,
  ClipboardList,
  Route,
  AlertTriangle,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
  IndianRupee,
  ShieldAlert,
  Bell,
  Layers,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/context/LanguageContext';

const ADMIN_NAV = [
  { label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
  { label: 'Shops', href: '/admin/shops', icon: Store },
  { label: 'Catalog Assist', href: '/admin/catalog', icon: ClipboardList },
  { label: 'Categories & Attrs', href: '/admin/categories', icon: Layers },
  { label: 'Master Catalog', href: '/admin/master-catalog', icon: Store },
  { label: 'Assisted Shopping', href: '/admin/assisted-shopping', icon: ClipboardList },
  { label: 'Commuters', href: '/admin/commuters', icon: Users },
  { label: 'Verification', href: '/admin/verification', icon: ShieldCheck },
  { label: 'Orders', href: '/admin/orders', icon: ClipboardList },
  { label: 'Route Pools', href: '/admin/route-pools', icon: Route },
  { label: 'Reservations & Ops', href: '/admin/delivery-operations', icon: ClipboardList },
  { label: 'Finances & COD', href: '/admin/finances', icon: IndianRupee },
  { label: 'Risk Alerts', href: '/admin/risk-alerts', icon: ShieldAlert },
  { label: 'Disputes', href: '/admin/disputes', icon: AlertTriangle },
  { label: 'Audit Logs', href: '/admin/audit-logs', icon: FileText },
  { label: 'Notifications', href: '/notifications', icon: Bell },
  { label: 'Settings', href: '/admin/settings', icon: Settings },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { t, language } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9F5] text-[#17251D]" data-shell="admin">
      <header className="sticky top-0 z-40 bg-[#0C3B1F] text-white border-b border-emerald-950 shadow-sm">
        <div className="mx-auto max-w-[1400px] px-4 py-2.5 flex items-center justify-between gap-3">
          <Link href="/admin/dashboard" className="flex items-center">
            <BrandLogo role="admin" lang={language} size="sm" />
          </Link>

          {/* Admin session is isolated: NO marketplace RoleSwitcher */}
          <div className="flex items-center gap-3">
            <LanguageSwitcher compact />
            <span className="hidden sm:inline text-xs text-slate-300">{user?.email}</span>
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
              aria-label="Toggle Admin Menu"
              className="md:hidden p-1.5 rounded-lg hover:bg-white/10"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 mx-auto w-full max-w-[1400px] flex flex-col md:flex-row">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Admin navigation"
          className="hidden md:block w-60 shrink-0 border-r border-slate-200 bg-white p-4 space-y-1"
        >
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Platform Operations
          </p>
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white font-bold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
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
            aria-label="Mobile admin navigation"
            className="md:hidden bg-white border-b border-slate-200 p-3 grid grid-cols-2 gap-2 text-xs"
          >
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-lg p-2.5 font-semibold ${
                    active ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-700'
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

        <main className="flex-1 min-w-0 pb-10">{children}</main>
      </div>
    </div>
  );
}
