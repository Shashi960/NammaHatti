import fs from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import {
  getLocalUploadDirectory,
  isLocalDiskUploadPermitted,
  UPLOAD_FILENAME_PATTERN,
} from '@/lib/uploads';

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    if (!isLocalDiskUploadPermitted()) {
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

    const uploadDir = path.resolve(getLocalUploadDirectory());
    const targetPath = path.resolve(uploadDir, filename);
    if (!targetPath.startsWith(uploadDir + path.sep)) {
      return NextResponse.json({ error: 'Invalid file path' }, { status: 400 });
    }

    const fileBuf = await fs.readFile(targetPath).catch(() => null);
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
        'Cache-Control': 'public, max-age=86400, immutable',
      },
    });
  } catch (err: any) {
    console.error('Serve uploaded image error:', err);
    return NextResponse.json({ error: 'Failed to serve image' }, { status: 500 });
  }
}
