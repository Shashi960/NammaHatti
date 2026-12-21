import React from 'react';
import { requirePageRole } from '@/lib/serverPageAuth';
import { BusinessShell } from '@/components/shells/BusinessShell';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';
import { BusinessStoreProvider } from '@/context/BusinessStoreContext';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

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
  const shops: any[] = await ShopModel.find({ ownerId: guard.session.userId })
    .sort({ createdAt: 1 })
    .lean();

  const initialStores = shops.map((s) => JSON.parse(JSON.stringify(toOwnerOrAdminShopDTO(s))));

  return (
    <BusinessStoreProvider initialStores={initialStores}>
      <BusinessShell>{children}</BusinessShell>
    </BusinessStoreProvider>
  );
}
