import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UploadAssetModel, UploadPurpose } from '@/models/UploadAsset';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import {
  detectSafeImageType,
  getActiveStorageDriver,
  getMaxImageUploadBytes,
  getMaxTotalStorageBytes,
  isLocalDiskUploadPermitted,
  storeUploadedImage,
  UploadVisibility,
} from '@/lib/uploads';
import { logEvent } from '@/lib/logger';

const BANNED_ID_DOCUMENT_PATTERN =
  /(aadhaar|aadhar|pan_?card|passport|voter_?id|driving_?licen[cs]e|dl_?(front|back|scan|screenshot)|rc_?(book|card)|id_?card|gov_?id|identity_?doc|number_?plate|licen[cs]e_?plate|vehicle_?photo|vehicle_?rc|id_?screenshot|video_?call|video_?record)/i;

const DISABLED_PILOT_PURPOSES = new Set([
  'partner_evidence',
  'vehicle_photo',
  'id_document',
  'video_recording',
]);

const ALLOWED_UPLOAD_PURPOSES_BY_ROLE: Record<string, readonly UploadPurpose[]> = {
  SHOP: ['store_asset'],
  TRAVELLER: ['partner_profile'],
  ADMIN: ['store_asset', 'partner_profile'],
};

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

    const hasPurposeField = formData.has('purpose');
    const purposeRaw = hasPurposeField ? String(formData.get('purpose')).trim() : '';
    const formStoreId = formData.get('storeId');

    // Legacy Phase 3/4A shop callers supply storeId without an explicit purpose field;
    // any supplied purpose is strictly validated and TRAVELLER must explicitly pass 'partner_profile'.
    const resolvedPurposeRaw = hasPurposeField
      ? purposeRaw
      : (session.activeRole === 'SHOP' || session.activeRole === 'ADMIN') &&
          typeof formStoreId === 'string' &&
          formStoreId.trim()
        ? 'store_asset'
        : '';

    if (!resolvedPurposeRaw) {
      return NextResponse.json(
        { error: 'Explicit upload purpose is required (store_asset or partner_profile).' },
        { status: 400 }
      );
    }

    if (DISABLED_PILOT_PURPOSES.has(resolvedPurposeRaw)) {
      return NextResponse.json(
        {
          error:
            `Upload category "${resolvedPurposeRaw}" is disabled under NammaPete pilot policy. Partners may upload a profile photograph only (no document, vehicle/number-plate, or video files).`,
        },
        { status: 400 }
      );
    }

    if (resolvedPurposeRaw !== 'store_asset' && resolvedPurposeRaw !== 'partner_profile') {
      return NextResponse.json(
        { error: `Invalid upload purpose "${resolvedPurposeRaw}".` },
        { status: 400 }
      );
    }

    const purpose: UploadPurpose = resolvedPurposeRaw;
    const allowedForRole = ALLOWED_UPLOAD_PURPOSES_BY_ROLE[session.activeRole] || [];
    if (!allowedForRole.includes(purpose)) {
      return NextResponse.json(
        {
          error: `Forbidden: Active role ${session.activeRole} is not permitted to upload purpose "${purpose}".`,
        },
        { status: 403 }
      );
    }

    const ip = getClientIp(req);
    if (purpose === 'partner_profile') {
      const partnerRate = await checkSharedRateLimit(
        `uploads:${purpose}:${session.userId}:${ip}`,
        10,
        15 * 60 * 1000
      );
      if (!partnerRate.allowed) {
        return NextResponse.json(
          { error: 'Partner upload rate limit exceeded. Please wait and try again.' },
          { status: 429, headers: { 'Retry-After': String(partnerRate.retryAfterSeconds) } }
        );
      }
    } else {
      const rate = await checkSharedRateLimit(`uploads:store:${session.userId}:${ip}`, 40, 10 * 60 * 1000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Upload rate limit exceeded. Please wait and try again.' },
          { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
        );
      }
    }

    const visibilityRaw = formData.get('visibility');
    const visibility: UploadVisibility =
      purpose === 'partner_profile'
        ? 'public'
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
      purpose === 'partner_profile' &&
      (BANNED_ID_DOCUMENT_PATTERN.test(fileObj.name || '') ||
        BANNED_ID_DOCUMENT_PATTERN.test(documentKind))
    ) {
      return NextResponse.json(
        {
          error:
            'Identity document scans, vehicle/number-plate photos, and video recordings cannot be uploaded under pilot privacy rules. Upload a clear face portrait only.',
        },
        { status: 400 }
      );
    }

    if (fileObj.size <= 0) {
      return NextResponse.json({ error: 'Uploaded file is empty' }, { status: 400 });
    }

    const maxBytes = getMaxImageUploadBytes();
    if (fileObj.size > maxBytes) {
      return NextResponse.json(
        { error: `Image exceeds maximum allowed size of ${Math.round((maxBytes / (1024 * 1024)) * 100) / 100} MB` },
        { status: 413 }
      );
    }

    const arrayBuffer = await fileObj.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) {
      return NextResponse.json(
        { error: `Image exceeds maximum allowed size of ${Math.round((maxBytes / (1024 * 1024)) * 100) / 100} MB` },
        { status: 413 }
      );
    }

    const totalQuotaBytes = getMaxTotalStorageBytes();
    const usageAgg = await UploadAssetModel.aggregate([
      { $group: { _id: null, totalBytes: { $sum: '$sizeBytes' } } },
    ]);
    const currentTotalBytes = usageAgg[0]?.totalBytes || 0;
    if (currentTotalBytes + arrayBuffer.byteLength > totalQuotaBytes) {
      logEvent({
        level: 'warn',
        category: 'STORAGE',
        event: 'STORAGE_QUOTA_EXCEEDED',
        message: 'Configured storage quota reached',
        actorId: session.userId,
        details: { currentTotalBytes, totalQuotaBytes },
      });
      return NextResponse.json(
        { error: 'Configured storage capacity limit reached. Please contact administrator.' },
        { status: 507 }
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
      logEvent({
        level: 'error',
        category: 'STORAGE',
        event: 'UPLOAD_STORAGE_FAILED',
        message: 'Upload storage adapter failed',
        actorId: session.userId,
        details: { purpose, error: storageErr?.message },
      });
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
