import React from 'react';
import { requirePageRole } from '@/lib/serverPageAuth';
import { CustomerShell } from '@/components/shells/CustomerShell';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';

export const dynamic = 'force-dynamic';

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const guard = await requirePageRole('CUSTOMER', '/customer/dashboard');
  if (!guard.allowed) {
    return <RoleAccessDenied session={guard.session} requiredRole="CUSTOMER" />;
  }

  return <CustomerShell>{children}</CustomerShell>;
}
