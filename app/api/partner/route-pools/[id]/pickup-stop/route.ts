import { NextRequest } from 'next/server';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { POST as travellerPickupStopPOST } from '@/app/api/traveller/route-pools/[id]/pickup-stop/route';

export async function POST(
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
  return travellerPickupStopPOST(req, context);
}
