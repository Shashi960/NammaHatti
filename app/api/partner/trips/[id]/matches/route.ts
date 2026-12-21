import { NextRequest } from 'next/server';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { GET as travellerTripMatchesGET } from '@/app/api/traveller/trips/[id]/matches/route';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const partnerAuth = await authorizeOperationalDeliveryPartner(auth.session, {
    allowAdminBypass: true,
  });
  if (!partnerAuth.authorized && partnerAuth.errorResponse) {
    return partnerAuth.errorResponse;
  }
  return travellerTripMatchesGET(req, context);
}
