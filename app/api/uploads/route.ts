import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UploadAssetModel, UploadPurpose } from '@/models/UploadAsset';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { checkRateLimit, getClientIp } from '@/lib/security';
import {
  detectSafeImageType,
  getActiveStorageDriver,
  isLocalDiskUploadPermitted,
  MAX_IMAGE_UPLOAD_BYTES,
  storeUploadedImage,
  UploadVisibility,
} from '@/lib/uploads';

const BANNED_ID_DOCUMENT_PATTERN =
  /(aadhaar|aadhar|pan_?card|passport|voter_?id|driving_?licen[cs]e|dl_?(front|back|scan)|rc_?book|id_?card|gov_?id|identity_?doc)/i;

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'TRAVELLER', 'ADMIN'], {
      allowMultipart: true,
    });
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    if (getActiveStorageDriver() !== 's3' && !isLocalDiskUploadPermitted()) {
      return NextResponse.json(
        {
          error:
            'Production storage is not configured. Configure STORAGE_DRIVER=s3 with S3/R2 credentials; local disk uploads are disabled in production.',
          storageMode: 'UNCONFIGURED_PROD',
        },
        { status: 501 }
      );
    }

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ error: 'Multipart form data required' }, { status: 400 });
    }

    const purposeRaw = String(formData.get('purpose') || 'store_asset');
    const purpose: UploadPurpose =
      purposeRaw === 'partner_profile' || purposeRaw === 'partner_evidence'
        ? purposeRaw
        : 'store_asset';

    const ip = getClientIp(req);
    if (purpose === 'partner_profile' || purpose === 'partner_evidence') {
      if (session.activeRole !== 'TRAVELLER' && session.activeRole !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Forbidden: Partner role required for partner uploads' },
          { status: 403 }
        );
      }
      const limit = purpose === 'partner_profile' ? 10 : 12;
      const partnerRate = checkRateLimit(
        `uploads:${purpose}:${session.userId}:${ip}`,
        limit,
        15 * 60 * 1000
      );
      if (!partnerRate.allowed) {
        return NextResponse.json(
          { error: 'Partner upload rate limit exceeded. Please wait and try again.' },
          { status: 429, headers: { 'Retry-After': String(partnerRate.retryAfterSeconds) } }
        );
      }
    } else {
      if (session.activeRole !== 'SHOP' && session.activeRole !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Forbidden: Business role required for store uploads' },
          { status: 403 }
        );
      }
      const rate = checkRateLimit(`uploads:store:${session.userId}:${ip}`, 40, 10 * 60 * 1000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Upload rate limit exceeded. Please wait and try again.' },
          { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
        );
      }
    }

    const formStoreId = formData.get('storeId');
    const visibilityRaw = formData.get('visibility');
    const visibility: UploadVisibility =
      purpose === 'partner_evidence'
        ? 'private'
        : visibilityRaw === 'private'
        ? 'private'
        : 'public';
    const fileEntry = formData.get('file');
    const documentKind = String(formData.get('documentKind') || '');

    await connectDB();

    let resolvedStoreId = '';
    let resolvedOwnerId = session.userId;

    if (purpose === 'store_asset') {
      const storeCheck = await authorizeBusinessStoreAccess(req, session, {
        body: { storeId: typeof formStoreId === 'string' ? formStoreId : undefined },
        requireExplicitStore: true,
        allowAdmin: true,
      });
      if (storeCheck.errorResponse) return storeCheck.errorResponse;
      resolvedStoreId = storeCheck.shop._id.toString();
      resolvedOwnerId = storeCheck.shop.ownerId;
    }

    const fileObj = fileEntry as unknown as {
      name?: string;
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

    if (
      (purpose === 'partner_evidence' || purpose === 'partner_profile') &&
      (BANNED_ID_DOCUMENT_PATTERN.test(fileObj.name || '') ||
        BANNED_ID_DOCUMENT_PATTERN.test(documentKind))
    ) {
      return NextResponse.json(
        {
          error:
            'Identity document scans (Aadhaar, PAN, driving licence, vehicle RC, or passport images) cannot be uploaded under pilot privacy rules. Identity is verified manually in person or via live check.',
        },
        { status: 400 }
      );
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

    let saved;
    try {
      saved = await storeUploadedImage(buf, detected.ext, visibility, detected.mime);
    } catch (storageErr: any) {
      return NextResponse.json(
        { error: storageErr?.message || 'Storage adapter failed', storageMode: 'UNCONFIGURED_PROD' },
        { status: 501 }
      );
    }

    await UploadAssetModel.create({
      filename: saved.filename,
      ownerId: resolvedOwnerId,
      storeId: resolvedStoreId,
      partnerId: purpose === 'store_asset' ? '' : session.userId,
      purpose,
      visibility: saved.visibility,
      storageDriver: saved.storageDriver,
      storageKey: saved.storageKey,
      mimeType: detected.mime,
      sizeBytes: buf.byteLength,
    });

    return NextResponse.json({
      success: true,
      ...(resolvedStoreId ? { storeId: resolvedStoreId } : {}),
      purpose,
      filename: saved.filename,
      url: saved.url,
      visibility: saved.visibility,
      mimeType: detected.mime,
      sizeBytes: buf.byteLength,
      storageMode: saved.storageMode,
    });
  } catch (err: any) {
    console.error('Upload error:', err);
    return NextResponse.json({ error: 'Failed to process image upload' }, { status: 500 });
  }
}
