import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toSafeUserDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const url = new URL(req.url);
    const role = url.searchParams.get('role');
    const query: any = {};
    if (role && role !== 'all') {
      query.role = role;
    }

    const users = await UserModel.find(query).select('-passwordHash').sort({ createdAt: -1 }).lean();
    return NextResponse.json({
      success: true,
      users: users.map((u: any) => toSafeUserDTO(u)),
    });
  } catch (err: any) {
    console.error('Get users error:', err);
    return NextResponse.json({ error: 'Failed to retrieve users' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const { userId, status } = body;

    if (!userId || !['ACTIVE', 'SUSPENDED'].includes(status)) {
      return NextResponse.json({ error: 'userId and status (ACTIVE/SUSPENDED) required' }, { status: 400 });
    }

    if (userId === session.userId && status === 'SUSPENDED') {
      return NextResponse.json({ error: 'Administrators cannot suspend themselves' }, { status: 400 });
    }

    await connectDB();
    const updateOps: any = { $set: { status } };
    if (status === 'SUSPENDED') {
      // Immediately invalidate all existing JWT sessions for suspended accounts
      updateOps.$inc = { tokenVersion: 1 };
    }

    const user = await UserModel.findByIdAndUpdate(userId, updateOps, { returnDocument: 'after' }).lean();
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: `USER_${status}`,
      targetType: 'USER',
      targetId: userId,
      details: { email: (user as any).email, name: (user as any).name, role: (user as any).role },
    });

    return NextResponse.json({ success: true, user: toSafeUserDTO(user) });
  } catch (err: any) {
    console.error('Update user error:', err);
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}
