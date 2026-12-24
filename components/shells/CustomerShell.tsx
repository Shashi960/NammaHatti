'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  MapPin,
  Search,
  ShoppingBag,
  User,
  LogOut,
  Menu,
  X,
  Home,
  LayoutGrid,
  Store,
  Package,
  HelpCircle,
  Bell,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { useCart } from '@/context/CartContext';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { BrandLogo } from '@/components/BrandLogo';
import { RoleSwitcher } from './RoleSwitcher';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';
import { useLanguage } from '@/context/LanguageContext';

const CUSTOMER_NAV = [
  { label: 'Home', href: '/customer/home', icon: Home, match: ['/customer/home', '/customer/dashboard', '/'] },
  { label: 'Categories', href: '/customer/categories', icon: LayoutGrid, match: ['/customer/categories'] },
  { label: 'Shops', href: '/customer/shops', icon: Store, match: ['/customer/shops', '/shops'] },
  { label: 'Search', href: '/customer/search', icon: Search, match: ['/customer/search', '/search'] },
  { label: 'Requests', href: '/customer/requests', icon: ShoppingBag, match: ['/customer/requests'] },
  { label: 'Request Anything', href: '/customer/request-anything', icon: ShoppingBag, match: ['/customer/request-anything'] },
  { label: 'Offers', href: '/customer/offers', icon: ShoppingBag, match: ['/customer/offers'] },
  { label: 'Favorites', href: '/customer/favorites', icon: Store, match: ['/customer/favorites'] },
  { label: 'My Orders', href: '/customer/orders', icon: Package, match: ['/customer/orders', '/orders'] },
  { label: 'Profile', href: '/customer/profile', icon: User, match: ['/customer/profile'] },
  { label: 'Support', href: '/customer/support', icon: HelpCircle, match: ['/customer/support', '/help'] },
];

export function CustomerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { currentLocation, hasCustomLocation, setCurrentLocation } = useLocation();
  const { totalItems } = useCart();
  const { t, language } = useLanguage();

  const [searchQuery, setSearchQuery] = useState('');
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'NammaPete';
  const brandTagline = process.env.NEXT_PUBLIC_BRAND_TAGLINE || 'Local Shops. Local Journeys. Local Connections.';

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const targetBase = pathname.startsWith('/customer') ? '/customer/search' : '/search';
    router.push(searchQuery.trim() ? `${targetBase}?q=${encodeURIComponent(searchQuery.trim())}` : targetBase);
  };

  const isNavActive = (matches: string[]) =>
    matches.some((m) => (m === '/' ? pathname === '/' : pathname === m || pathname.startsWith(`${m}/`)));

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9F5] text-[#17251D]" data-shell="customer">
      <header className="sticky top-0 z-40 bg-[#14532D] text-white shadow-md">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 py-2.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
              <Link href={user ? '/customer/dashboard' : '/'} className="flex items-center min-w-0 max-w-full">
                <BrandLogo role="customer" lang={language} showKannada showTagline size="md" />
              </Link>

              <button
                type="button"
                onClick={() => setShowLocationModal(true)}
                className="hidden lg:flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs border border-white/20 hover:bg-white/20"
              >
                <MapPin className="h-3.5 w-3.5 text-teal-200 shrink-0" />
                <span className="max-w-[130px] truncate font-semibold">
                  {hasCustomLocation && currentLocation.city ? currentLocation.city : 'Set Location'}
                </span>
                <ChevronDown className="h-3 w-3 opacity-80" />
              </button>
            </div>

            <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md">
              <div className="relative w-full">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search local products & shops..."
                  className="w-full rounded-full bg-white py-2 pl-4 pr-10 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-300"
                />
                <button
                  type="submit"
                  aria-label="Search products"
                  className="absolute right-1 top-1 bottom-1 px-3 rounded-full text-[#0f766e] hover:bg-teal-50"
                >
                  <Search className="h-4 w-4" />
                </button>
              </div>
            </form>

            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <LanguageSwitcher compact />
              <RoleSwitcher compact />

              <Link
                href={user ? '/customer/cart' : '/cart'}
                className="relative flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20"
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="hidden sm:inline">{t('nav.cart', 'Cart')}</span>
                {totalItems > 0 && (
                  <span className="rounded-full bg-[#e11d48] px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                    {totalItems}
                  </span>
                )}
              </Link>

              {user ? (
                <div className="relative hidden md:block">
                  <button
                    type="button"
                    onClick={() => setAccountOpen((prev) => !prev)}
                    className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#0f766e] shadow-sm hover:bg-teal-50"
                  >
                    <User className="h-3.5 w-3.5" />
                    <span className="max-w-[90px] truncate">{user.name.split(' ')[0]}</span>
                    <ChevronDown className="h-3 w-3" />
                  </button>
                  {accountOpen && (
                    <div className="absolute right-0 mt-2 w-48 rounded-xl bg-white py-1 shadow-xl ring-1 ring-black/5 text-slate-800 z-50">
                      <Link
                        href="/customer/profile"
                        onClick={() => setAccountOpen(false)}
                        className="block px-4 py-2 text-xs hover:bg-slate-50"
                      >
                        Profile & Addresses
                      </Link>
                      <Link
                        href="/customer/orders"
                        onClick={() => setAccountOpen(false)}
                        className="block px-4 py-2 text-xs hover:bg-slate-50"
                      >
                        My Orders
                      </Link>
                      <Link
                        href="/notifications"
                        onClick={() => setAccountOpen(false)}
                        className="block px-4 py-2 text-xs hover:bg-slate-50"
                      >
                        Notifications
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          void logout();
                        }}
                        className="flex w-full items-center gap-1.5 border-t border-slate-100 px-4 py-2 text-xs text-rose-600 hover:bg-rose-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/login"
                  className="rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#0f766e] shadow-sm hover:bg-teal-50"
                >
                  Login
                </Link>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((p) => !p)}
                aria-label="Toggle Menu"
                className="md:hidden p-1.5 rounded-lg hover:bg-white/15"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Desktop Role Navigation Strip */}
          <nav
            aria-label="Customer navigation"
            className="hidden md:flex items-center justify-between border-t border-teal-600/50 mt-2.5 pt-2 text-xs"
          >
            <div className="flex items-center gap-1 overflow-x-auto">
              {CUSTOMER_NAV.map((item) => {
                const active = isNavActive(item.match);
                return (
                  <Link
                    key={item.href}
                    href={user ? item.href : item.href === '/customer/home' ? '/' : item.href.replace('/customer', '')}
                    className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                      active ? 'bg-white text-[#0f766e]' : 'text-teal-100 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
            <Link
              href="/notifications"
              className="flex items-center gap-1 text-teal-100 hover:text-white font-semibold"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Alerts</span>
            </Link>
          </nav>

          {/* Mobile Search + Location Strip */}
          <div className="mt-2 md:hidden space-y-1.5">
            <form onSubmit={handleSearch} className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search local products & shops..."
                className="w-full rounded-full bg-white py-1.5 pl-4 pr-9 text-xs text-slate-900"
              />
              <button type="submit" aria-label="Search" className="absolute right-2.5 top-1.5 text-[#0f766e]">
                <Search className="h-4 w-4" />
              </button>
            </form>
            <div className="flex items-center justify-between text-[11px] text-teal-100">
              <span className="truncate flex items-center gap-1">
                <MapPin className="h-3 w-3 shrink-0" />
                <span>Delivering to: <strong>{currentLocation.city}</strong></span>
              </span>
              <button
                type="button"
                onClick={() => setShowLocationModal(true)}
                className="font-bold text-white underline shrink-0"
              >
                Change
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="md:hidden mt-2 pt-2 border-t border-teal-600/50 grid grid-cols-2 gap-2 text-xs">
              {CUSTOMER_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg bg-white/10 px-3 py-2 font-semibold text-white hover:bg-white/20"
                >
                  {item.label}
                </Link>
              ))}
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void logout();
                  }}
                  className="col-span-2 rounded-lg bg-rose-600/80 px-3 py-2 font-semibold text-white text-center"
                >
                  Sign Out
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 pb-20 md:pb-8">{children}</main>

      {/* Mobile Bottom Nav (Customer only — no Partner/Business/Admin buttons) */}
      <nav
        aria-label="Mobile customer bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 py-1.5 shadow-lg"
      >
        <div className="flex items-center justify-around">
          {[
            { label: 'Home', href: user ? '/customer/home' : '/', icon: Home },
            { label: 'Categories', href: '/customer/categories', icon: LayoutGrid },
            { label: 'Shops', href: '/customer/shops', icon: Store },
            { label: 'Cart', href: '/customer/cart', icon: ShoppingBag, badge: totalItems },
            { label: 'Orders', href: user ? '/customer/orders' : '/login', icon: Package },
          ].map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex flex-col items-center flex-1 py-1 text-[10px] ${
                  active ? 'text-[#0f766e] font-bold' : 'text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="absolute -top-1.5 -right-2 rounded-full bg-[#e11d48] px-1 text-[9px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="mt-0.5">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {showLocationModal && (
        <LocationPicker
          initialLocation={currentLocation}
          title="Select Delivery Address"
          onConfirm={(loc) => {
            setCurrentLocation(loc);
            setShowLocationModal(false);
          }}
          onClose={() => setShowLocationModal(false)}
        />
      )}
    </div>
  );
}
