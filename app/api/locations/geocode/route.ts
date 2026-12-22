import { NextRequest, NextResponse } from 'next/server';
import { mapService } from '@/services/MapService';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`locations:geocode:${ip}`, 40, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many location requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();

    if (body.type === 'reverse' && typeof body.lat === 'number' && typeof body.lng === 'number') {
      const location = await mapService.reverseGeocode(body.lat, body.lng);
      return NextResponse.json({ success: true, location });
    }

    if (body.address && typeof body.address === 'string' && body.address.trim().length <= 300) {
      const locations = await mapService.geocode(body.address.trim());
      return NextResponse.json({ success: true, locations });
    }

    return NextResponse.json(
      { error: 'Provide either { address } or { type: "reverse", lat, lng }' },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('Geocode API error:', err);
    return NextResponse.json({ error: 'Failed to process location request' }, { status: 500 });
  }
}
