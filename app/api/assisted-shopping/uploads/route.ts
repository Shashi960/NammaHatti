import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit } from '@/lib/rateLimit';
import { getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { processAndStoreReferenceImage, MAX_ASSISTED_UPLOAD_BYTES } from '@/lib/imagePipeline';
import { UploadAssetModel } from '@/models/UploadAsset';

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req, { allowMultipart: true });
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, undefined, {
    allowMultipart: true,
  });
  if (errorResponse || !session) return errorResponse!;

  const ip = getClientIp(req);
  const rate = await checkSharedRateLimit(`assisted-upload:${session.userId}:${ip}`, 20, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many image uploads. Please wait.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  try {
    const fd = await req.formData();
    const file = fd.get('file') as File | null;
    if (!file || typeof (file as any).arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
    }
    if (file.size > MAX_ASSISTED_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'File exceeds 10 MB maximum limit' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const bundle = await processAndStoreReferenceImage(buf, 'private');

    await connectDB();
    await UploadAssetModel.create([
      {
        filename: bundle.main.filename,
        storageDriver: bundle.main.storageDriver,
        storageKey: bundle.main.storageKey,
        visibility: 'private',
        purpose: 'assisted_request_ref',
        ownerId: session.userId,
        mimeType: 'image/webp',
        sizeBytes: bundle.compressedBytes,
      },
      {
        filename: bundle.thumbnail.filename,
        storageDriver: bundle.thumbnail.storageDriver,
        storageKey: bundle.thumbnail.storageKey,
        visibility: 'private',
        purpose: 'assisted_request_thumb',
        ownerId: session.userId,
        mimeType: 'image/webp',
        sizeBytes: bundle.thumbnailBytes,
      },
    ]);

    return NextResponse.json(
      {
        imageUrl: bundle.main.url,
        thumbnailUrl: bundle.thumbnail.url,
        sha256: bundle.sha256,
        originalBytes: bundle.originalBytes,
        compressedBytes: bundle.compressedBytes,
        width: bundle.width,
        height: bundle.height,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Image upload failed' }, { status: 400 });
  }
}
