import React from 'react';
import { redirect } from 'next/navigation';
import { requirePageRole, buildQueryString } from '@/lib/serverPageAuth';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';

export const dynamic = 'force-dynamic';

export default async function LegacyTravellerVerificationRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const qs = buildQueryString(sp);
  const guard = await requirePageRole('TRAVELLER', `/traveller/verification${qs}`);
  if (!guard.allowed) {
    return <RoleAccessDenied session={guard.session} requiredRole="TRAVELLER" />;
  }
  redirect(`/partner/verification${qs}`);
}
