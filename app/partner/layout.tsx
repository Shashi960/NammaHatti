import React from 'react';
import { requirePageRole } from '@/lib/serverPageAuth';
import { PartnerShell } from '@/components/shells/PartnerShell';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';
import { connectDB } from '@/lib/mongodb';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';

export const dynamic = 'force-dynamic';

export default async function PartnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const guard = await requirePageRole('TRAVELLER', '/partner/home');
  if (!guard.allowed) {
    return <RoleAccessDenied session={guard.session} requiredRole="TRAVELLER" />;
  }

  await connectDB();
  const [kyc, locality]: [any, any] = await Promise.all([
    KYCVerificationModel.findOne({ partnerId: guard.session.userId }).select('status').lean(),
    PartnerLocalityModel.findOne({ partnerId: guard.session.userId })
      .select('localityName city radiusKm')
      .lean(),
  ]);

  const localitySummary = locality
    ? `${locality.localityName || locality.city} (${locality.radiusKm || 5} km)`
    : undefined;

  return (
    <PartnerShell kycStatus={kyc?.status || 'PENDING'} localitySummary={localitySummary}>
      {children}
    </PartnerShell>
  );
}
