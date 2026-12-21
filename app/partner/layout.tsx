import React from 'react';
import { requirePageRole } from '@/lib/serverPageAuth';
import { PartnerShell } from '@/components/shells/PartnerShell';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';
import { connectDB } from '@/lib/mongodb';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { getAdminPartnerApprovalReadiness } from '@/lib/partnerVerification';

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
  const [profile, kyc, locality]: [any, any, any] = await Promise.all([
    PartnerProfileModel.findOne({ partnerId: guard.session.userId }).lean(),
    KYCVerificationModel.findOne({ partnerId: guard.session.userId }).select('status').lean(),
    PartnerLocalityModel.findOne({ partnerId: guard.session.userId }).lean(),
  ]);

  const readiness = getAdminPartnerApprovalReadiness(profile, locality);
  const effectiveStatus =
    profile?.verificationStatus === 'VERIFIED' && readiness.ready
      ? 'VERIFIED'
      : profile?.verificationStatus === 'VERIFIED'
      ? 'PENDING_VERIFICATION'
      : profile?.verificationStatus || kyc?.status || 'DRAFT';

  const localitySummary = locality
    ? `${locality.localityName || locality.city} (${locality.radiusKm || 5} km)`
    : undefined;

  return (
    <PartnerShell kycStatus={effectiveStatus} localitySummary={localitySummary}>
      {children}
    </PartnerShell>
  );
}
