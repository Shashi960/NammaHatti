import { NextRequest, NextResponse } from 'next/server';
import { mapService } from '@/services/MapService';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`locations:distance:${ip}`, 40, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many distance requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const { origin, destination } = body;

    if (!origin || !destination || typeof origin.lat !== 'number' || typeof destination.lat !== 'number') {
      return NextResponse.json({ error: 'Origin and destination lat/lng required' }, { status: 400 });
    }

    const result = await mapService.calculateDistance(origin, destination);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Distance calculation error:', err);
    return NextResponse.json({ error: 'Failed to calculate distance' }, { status: 500 });
  }
}
