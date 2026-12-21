import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toAdminActionDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const logs = await AdminActionModel.find().sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({
      success: true,
      count: logs.length,
      logs: logs.map((l: any) => toAdminActionDTO(l)),
    });
  } catch (err: any) {
    console.error('Get logs error:', err);
    return NextResponse.json({ error: 'Failed to retrieve admin logs' }, { status: 500 });
  }
}
