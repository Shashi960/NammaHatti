'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldAlert, ArrowRight, ArrowLeftRight, Loader2 } from 'lucide-react';
import { UserRole, UserSession } from '@/types/auth';
import { getDashboardPathForRole } from '@/lib/redirects';
import { useAuth } from '@/context/AuthContext';

interface RoleAccessDeniedProps {
  session: UserSession;
  requiredRole: UserRole;
}

const ROLE_NAME: Record<UserRole, string> = {
  CUSTOMER: 'Customer',
  SHOP: 'Shop Owner (Business)',
  TRAVELLER: 'Delivery Partner (Commuter)',
  ADMIN: 'Administrator',
};

export function RoleAccessDenied({ session, requiredRole }: RoleAccessDeniedProps) {
  const { switchRole } = useAuth();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [err, setErr] = useState('');

  const canSwitch =
    requiredRole !== 'ADMIN' &&
    session.activeRole !== 'ADMIN' &&
    Array.isArray(session.roles) &&
    session.roles.includes(requiredRole);

  const ownDashboard = getDashboardPathForRole(session.activeRole || session.role);

  const handleSwitch = async () => {
    setErr('');
    setSwitching(true);
    const res = await switchRole(requiredRole);
    setSwitching(false);
    if (res.success) {
      router.push(res.redirectTo || getDashboardPathForRole(requiredRole));
      router.refresh();
    } else {
      setErr(res.error || 'Could not switch role');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-7 shadow-lg text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <span className="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800 uppercase tracking-wider">
            Access Denied · 403
          </span>
          <h1 className="text-xl font-extrabold text-slate-900">Role Authorization Required</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            This area is restricted to <strong>{ROLE_NAME[requiredRole]}</strong> accounts.
            Your current active mode is <strong>{ROLE_NAME[session.activeRole]}</strong>.
          </p>
        </div>

        {err && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
            {err}
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-2">
          {canSwitch && (
            <button
              type="button"
              onClick={handleSwitch}
              disabled={switching}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0f766e] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-teal-800 transition-colors disabled:opacity-60"
            >
              {switching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowLeftRight className="h-3.5 w-3.5" />
              )}
              <span>Switch Active Mode to {ROLE_NAME[requiredRole]}</span>
            </button>
          )}

          <Link
            href={ownDashboard}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <span>Return to My Dashboard</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
