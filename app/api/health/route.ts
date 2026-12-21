import { NextResponse } from 'next/server';
import { connectDB, isTransactionSupported } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const conn = await connectDB();
    const dbReady = conn.connection.readyState === 1;
    const transactionsSupported = await isTransactionSupported();

    return NextResponse.json(
      {
        status: dbReady ? 'ok' : 'degraded',
        dbConnected: dbReady,
        transactionsSupported,
        timestamp: new Date().toISOString(),
      },
      { status: dbReady ? 200 : 503 }
    );
  } catch {
    return NextResponse.json(
      {
        status: 'error',
        dbConnected: false,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
