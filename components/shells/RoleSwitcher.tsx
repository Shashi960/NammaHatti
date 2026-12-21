'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { UserRole } from '@/types/auth';

const ROLE_LABELS: Record<Exclude<UserRole, 'ADMIN'>, string> = {
  CUSTOMER: 'Customer',
  SHOP: 'Business',
  TRAVELLER: 'Partner',
};

export function RoleSwitcher({ compact = false }: { compact?: boolean }) {
  const { user, switchRole } = useAuth();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);

  if (!user || user.activeRole === 'ADMIN') return null;

  const switchableRoles = (user.roles || []).filter(
    (r): r is Exclude<UserRole, 'ADMIN'> => r !== 'ADMIN'
  );

  if (switchableRoles.length <= 1) return null;

  const handleChange = async (nextRole: UserRole) => {
    if (nextRole === user.activeRole || switching) return;
    setSwitching(true);
    const res = await switchRole(nextRole);
    setSwitching(false);
    if (res.success && res.redirectTo) {
      router.push(res.redirectTo);
      router.refresh();
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-2.5 py-1 text-xs">
      {switching ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : (
        <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 opacity-85" />
      )}
      {!compact && <span className="hidden xl:inline text-[11px] opacity-85">Mode:</span>}
      <select
        aria-label="Switch active role"
        value={user.activeRole}
        disabled={switching}
        onChange={(e) => handleChange(e.target.value as UserRole)}
        className="bg-transparent font-bold text-xs focus:outline-none cursor-pointer pr-1"
      >
        {switchableRoles.map((r) => (
          <option key={r} value={r} className="text-slate-900 bg-white">
            {ROLE_LABELS[r]}
          </option>
        ))}
      </select>
    </div>
  );
}
