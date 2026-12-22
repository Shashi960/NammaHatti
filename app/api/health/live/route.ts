import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Minimal liveness probe (zero DB calls, zero environment/secret exposure).
 */
export async function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      service: 'waybasket',
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
