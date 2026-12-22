'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Notification } from '@/types/notification';
import { Bell, CheckCheck, ArrowLeft, Settings2, ArrowRight, Loader2 } from 'lucide-react';

interface NotifPrefs {
  inAppEnabled: boolean;
  orderUpdates: boolean;
  productRequests: boolean;
  commuteReminders: boolean;
  financeUpdates: boolean;
  browserPushConsent: boolean;
}

const DEFAULT_PREFS: NotifPrefs = {
  inAppEnabled: true,
  orderUpdates: true,
  productRequests: true,
  commuteReminders: true,
  financeUpdates: true,
  browserPushConsent: false,
};

export default function NotificationsPage() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefMsg, setPrefMsg] = useState('');

  const loadNotifications = async () => {
    try {
      setLoading(true);
      const [nRes, pRes] = await Promise.all([
        fetch('/api/notifications'),
        fetch('/api/notifications/preferences'),
      ]);
      const data = await nRes.json().catch(() => ({}));
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        setUnreadCount(
          typeof data.unreadCount === 'number'
            ? data.unreadCount
            : data.notifications.filter((n: any) => !n.isRead).length
        );
      }
      if (pRes.ok) {
        const pd = await pRes.json().catch(() => ({}));
        if (pd.preferences) setPrefs({ ...DEFAULT_PREFS, ...pd.preferences });
      }
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadNotifications();
  }, [user]);

  const handleMarkAllRead = async () => {
    const res = await fetch('/api/notifications', { method: 'PUT' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
  };

  const handleMarkRead = async (id: string) => {
    const res = await fetch(`/api/notifications/${id}/read`, { method: 'POST' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    setPrefMsg('');
    try {
      let nextPush = prefs.browserPushConsent;
      if (nextPush && typeof window !== 'undefined' && 'Notification' in window) {
        if (window.Notification.permission === 'default') {
          const perm = await window.Notification.requestPermission();
          if (perm !== 'granted') nextPush = false;
        } else if (window.Notification.permission === 'denied') {
          nextPush = false;
        }
      }
      const payload = { ...prefs, browserPushConsent: nextPush };
      const res = await fetch('/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setPrefs(payload);
        setPrefMsg('Preferences saved cleanly (no SMS or paid email providers enabled).');
      }
    } finally {
      setSavingPrefs(false);
    }
  };

  const backHref =
    user?.activeRole === 'ADMIN'
      ? '/admin/dashboard'
      : user?.activeRole === 'SHOP'
      ? '/business/dashboard'
      : user?.activeRole === 'TRAVELLER'
      ? '/partner/home'
      : '/customer/orders';

  const getEntityHref = (notif: Notification): string | null => {
    if (!notif.entityId) return null;
    if (notif.entityType === 'ORDER') return `/orders/${notif.entityId}`;
    if (notif.entityType === 'PRODUCT_REQUEST') {
      return user?.activeRole === 'SHOP' ? '/business/requests' : '/customer/requests';
    }
    if (notif.entityType === 'TRIP') return `/partner/trips/${notif.entityId}/matches`;
    if (notif.entityType === 'ROUTE_POOL') return `/partner/route-pools/${notif.entityId}`;
    if (notif.entityType === 'SETTLEMENT') {
      return user?.activeRole === 'ADMIN'
        ? '/admin/finances'
        : user?.activeRole === 'SHOP'
        ? '/business/finances'
        : '/partner/earnings';
    }
    if (notif.entityType === 'RISK') return '/admin/risk-alerts';
    return null;
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <Link href={backHref} className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-500 hover:text-[#0f766e]">
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Dashboard</span>
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Bell className="h-6 w-6 text-[#0f766e]" />
            <span>Notification Centre</span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[#0f766e] px-2.5 py-0.5 text-xs font-bold text-white">
                {unreadCount} unread
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            In-app updates for orders, product requests, commutes, verification, and settlements. PINs and private addresses are always redacted.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrefs((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Preferences</span>
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm"
            >
              <CheckCheck className="h-3.5 w-3.5 text-[#0f766e]" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </div>

      {showPrefs && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs shadow-sm">
          <h2 className="font-bold text-sm text-slate-900">Notification Preferences</h2>
          {prefMsg && <p className="text-emerald-700 font-semibold">{prefMsg}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                ['inAppEnabled', 'In-App Notifications'],
                ['orderUpdates', 'Order & Custody Updates'],
                ['productRequests', 'Product Request Alerts'],
                ['commuteReminders', 'Commute & Opportunity Reminders'],
                ['financeUpdates', 'Earnings & Settlement Updates'],
                ['browserPushConsent', 'Browser Push Consent (Local Only)'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                />
                <span className="font-semibold text-slate-700">{label}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={savingPrefs}
            onClick={() => void handleSavePrefs()}
            className="rounded-full bg-[#0f766e] px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {savingPrefs ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-[#0f766e]" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          You have no notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => {
            const href = getEntityHref(notif);
            return (
              <div
                key={notif._id}
                onClick={() => !notif.isRead && void handleMarkRead(notif._id)}
                className={`rounded-xl border p-4 transition-all cursor-pointer ${
                  notif.isRead
                    ? 'bg-white border-slate-200'
                    : 'bg-teal-50/60 border-teal-200 shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-xs text-slate-900">{notif.title}</h4>
                      {!notif.isRead && <span className="h-2 w-2 rounded-full bg-[#0f766e]" />}
                    </div>
                    <p className="text-xs text-slate-600">{notif.message}</p>
                    <span className="text-[10px] text-slate-400">
                      {new Date(notif.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {href && (
                    <Link
                      href={href}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0f766e] hover:underline shrink-0"
                    >
                      <span>View</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
