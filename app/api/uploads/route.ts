import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { checkRateLimit, getClientIp } from '@/lib/security';
import {
  detectSafeImageType,
  isLocalDiskUploadPermitted,
  MAX_IMAGE_UPLOAD_BYTES,
  saveSafeLocalImage,
} from '@/lib/uploads';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN'], { allowMultipart: true });
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    if (!isLocalDiskUploadPermitted()) {
      return NextResponse.json(
        {
          error:
            'Production cloud object storage (S3/R2) is not configured yet. Local disk uploads are disabled in production mode.',
          storageMode: 'UNCONFIGURED_PROD',
        },
        { status: 501 }
      );
    }

    const ip = getClientIp(req);
    const rate = checkRateLimit(`uploads:store:${session.userId}:${ip}`, 40, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Upload rate limit exceeded. Please wait and try again.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ error: 'Multipart form data required' }, { status: 400 });
    }

    const formStoreId = formData.get('storeId');
    const fileEntry = formData.get('file');

    await connectDB();
    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      body: { storeId: typeof formStoreId === 'string' ? formStoreId : undefined },
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const fileObj = fileEntry as unknown as {
      size?: number;
      arrayBuffer?: () => Promise<ArrayBuffer>;
    } | null;

    if (
      !fileObj ||
      typeof fileObj !== 'object' ||
      typeof fileObj.arrayBuffer !== 'function' ||
      typeof fileObj.size !== 'number'
    ) {
      return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
    }

    if (fileObj.size <= 0) {
      return NextResponse.json({ error: 'Uploaded file is empty' }, { status: 400 });
    }

    if (fileObj.size > MAX_IMAGE_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `Image exceeds maximum allowed size of ${MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024)} MB` },
        { status: 413 }
      );
    }

    const arrayBuffer = await fileObj.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_IMAGE_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `Image exceeds maximum allowed size of ${MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024)} MB` },
        { status: 413 }
      );
    }

    const buf = Buffer.from(arrayBuffer);
    const detected = detectSafeImageType(buf);
    if (!detected) {
      return NextResponse.json(
        { error: 'Invalid image content. Only real PNG, JPEG, and WebP images are permitted.' },
        { status: 400 }
      );
    }

    const saved = await saveSafeLocalImage(buf, detected.ext);

    return NextResponse.json({
      success: true,
      storeId: storeCheck.shop._id.toString(),
      filename: saved.filename,
      url: saved.url,
      mimeType: detected.mime,
      sizeBytes: buf.byteLength,
      storageMode: saved.storageMode,
    });
  } catch (err: any) {
    console.error('Upload error:', err);
    return NextResponse.json({ error: 'Failed to process image upload' }, { status: 500 });
  }
}
