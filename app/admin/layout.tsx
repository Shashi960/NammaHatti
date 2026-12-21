import React from 'react';
import { requirePageRole } from '@/lib/serverPageAuth';
import { AdminShell } from '@/components/shells/AdminShell';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const guard = await requirePageRole('ADMIN', '/admin/dashboard');
  if (!guard.allowed) {
    return <RoleAccessDenied session={guard.session} requiredRole="ADMIN" />;
  }

  return <AdminShell>{children}</AdminShell>;
}
