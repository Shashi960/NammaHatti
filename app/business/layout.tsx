import React from 'react';
import { requirePageRole } from '@/lib/serverPageAuth';
import { BusinessShell } from '@/components/shells/BusinessShell';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';

export const dynamic = 'force-dynamic';

export default async function BusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const guard = await requirePageRole('SHOP', '/business/dashboard');
  if (!guard.allowed) {
    return <RoleAccessDenied session={guard.session} requiredRole="SHOP" />;
  }

  await connectDB();
  const shop: any = await ShopModel.findOne({ ownerId: guard.session.userId })
    .select('businessName verificationStatus')
    .lean();

  return (
    <BusinessShell
      shopName={shop?.businessName}
      verificationStatus={shop?.verificationStatus}
    >
      {children}
    </BusinessShell>
  );
}
