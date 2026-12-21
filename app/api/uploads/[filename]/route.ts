import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UploadAssetModel } from '@/models/UploadAsset';
import { getAuthenticatedSession } from '@/lib/auth';
import {
  fetchStoredImage,
  getActiveStorageDriver,
  isLocalDiskUploadPermitted,
  UPLOAD_FILENAME_PATTERN,
} from '@/lib/uploads';

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    if (getActiveStorageDriver() !== 's3' && !isLocalDiskUploadPermitted()) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const { filename } = await context.params;
    if (!UPLOAD_FILENAME_PATTERN.test(filename)) {
      return NextResponse.json({ error: 'Invalid file identifier' }, { status: 400 });
    }

    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const mime = MIME_BY_EXT[ext];
    if (!mime) {
      return NextResponse.json({ error: 'Unsupported media type' }, { status: 400 });
    }

    await connectDB();
    const asset: any = await UploadAssetModel.findOne({ filename }).lean();

    const visibility = asset?.visibility === 'private' ? 'private' : 'public';
    if (visibility === 'private') {
      const session = await getAuthenticatedSession(req);
      if (!session) {
        return NextResponse.json({ error: 'Unauthorized: Private evidence requires sign in' }, { status: 401 });
      }
      const isAuthorized =
        session.activeRole === 'ADMIN' || (asset?.ownerId && asset.ownerId === session.userId);
      if (!isAuthorized) {
        return NextResponse.json(
          { error: 'Forbidden: Only store owner or platform admin may view private evidence' },
          { status: 403 }
        );
      }
    }

    const fileBuf = await fetchStoredImage(filename, visibility, asset?.storageKey);
    if (!fileBuf) {
      return NextResponse.json({ error: 'Image not found' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(fileBuf), {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(fileBuf.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control':
          visibility === 'private'
            ? 'private, no-store, max-age=0'
            : 'public, max-age=86400, immutable',
      },
    });
  } catch (err: any) {
    console.error('Serve uploaded image error:', err);
    return NextResponse.json({ error: 'Failed to serve image' }, { status: 500 });
  }
}
