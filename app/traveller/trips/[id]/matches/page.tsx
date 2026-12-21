import React from 'react';
import { redirect } from 'next/navigation';
import { requirePageRole, buildQueryString } from '@/lib/serverPageAuth';
import { RoleAccessDenied } from '@/components/shells/RoleAccessDenied';

export const dynamic = 'force-dynamic';

export default async function LegacyTravellerTripMatchesRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const qs = buildQueryString(sp);
  const safeId = encodeURIComponent(id);
  const guard = await requirePageRole('TRAVELLER', `/traveller/trips/${safeId}/matches${qs}`);
  if (!guard.allowed) {
    return <RoleAccessDenied session={guard.session} requiredRole="TRAVELLER" />;
  }
  redirect(`/partner/trips/${safeId}/matches${qs}`);
}
