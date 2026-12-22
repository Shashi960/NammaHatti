import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { logEvent } from './logger';

export const DEFAULT_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMAGE_UPLOAD_BYTES = DEFAULT_IMAGE_UPLOAD_BYTES;
export const UPLOAD_FILENAME_PATTERN = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export function getMaxImageUploadBytes(): number {
  const raw = Number(process.env.MAX_UPLOAD_FILE_BYTES);
  if (Number.isFinite(raw) && raw >= 65536 && raw <= 25 * 1024 * 1024) {
    return Math.floor(raw);
  }
  return DEFAULT_IMAGE_UPLOAD_BYTES;
}

export function getMaxTotalStorageBytes(): number {
  const mb = Number(process.env.MAX_TOTAL_STORAGE_MB);
  if (Number.isFinite(mb) && mb >= 1 && mb <= 1024 * 1024) {
    return Math.floor(mb * 1024 * 1024);
  }
  return 2048 * 1024 * 1024; // 2 GB default quota
}

export type StorageDriver = 'local' | 's3';
export type UploadVisibility = 'public' | 'private';

export interface DetectedImageType {
  ext: 'jpg' | 'png' | 'webp';
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface StoredImageResult {
  filename: string;
  url: string;
  storageMode: 'LOCAL_DEV' | 'S3_COMPATIBLE';
  storageDriver: StorageDriver;
  storageKey: string;
  visibility: UploadVisibility;
}

export function detectSafeImageType(buf: Buffer): DetectedImageType | null {
  if (!buf || buf.length < 12) return null;

  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

export function getActiveStorageDriver(): StorageDriver {
  return process.env.STORAGE_DRIVER?.toLowerCase() === 's3' ? 's3' : 'local';
}

export function isLocalDiskUploadPermitted(): boolean {
  if (getActiveStorageDriver() === 's3') return false;
  return (
    process.env.NODE_ENV !== 'production' ||
    process.env.ALLOW_LOCAL_UPLOADS === 'true' ||
    process.env.ALLOW_HTTP_LOCAL === 'true'
  );
}

export function resetStorageConfigForTest(): void {
  // Configuration is read dynamically from process.env per operation for testability
}

export interface S3Config {
  endpoint: string;
  region: string;
  bucketPublic: string;
  bucketPrivate: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export function getValidatedS3Config(): S3Config {
  const endpoint = (process.env.STORAGE_S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const region = (process.env.STORAGE_S3_REGION || 'auto').trim();
  const bucketPublic = (process.env.STORAGE_S3_BUCKET_PUBLIC || '').trim();
  const bucketPrivate = (process.env.STORAGE_S3_BUCKET_PRIVATE || bucketPublic).trim();
  const accessKeyId = (process.env.STORAGE_S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.STORAGE_S3_SECRET_ACCESS_KEY || '').trim();
  const forcePathStyle = process.env.STORAGE_S3_FORCE_PATH_STYLE !== 'false';

  if (!endpoint || !bucketPublic || !bucketPrivate || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'STORAGE_DRIVER=s3 is selected, but required S3/R2 credentials or bucket environment variables are missing.'
    );
  }

  return {
    endpoint,
    region,
    bucketPublic,
    bucketPrivate,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function buildS3SignedRequest(params: {
  method: 'PUT' | 'GET' | 'DELETE';
  cfg: S3Config;
  bucket: string;
  objectKey: string;
  payload: Buffer;
  contentType?: string;
}): { url: string; headers: Record<string, string> } {
  const parsedEndpoint = new URL(params.cfg.endpoint);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(params.payload);

  const canonicalUri = params.cfg.forcePathStyle
    ? `/${params.bucket}/${params.objectKey}`
    : `/${params.objectKey}`;

  const targetHost = params.cfg.forcePathStyle
    ? parsedEndpoint.host
    : `${params.bucket}.${parsedEndpoint.host}`;

  const targetUrl = `${parsedEndpoint.protocol}//${targetHost}${canonicalUri}`;

  const signedHeaderMap: Record<string, string> = {
    host: targetHost,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    signedHeaderMap['content-type'] = params.contentType;
  }

  const sortedHeaderKeys = Object.keys(signedHeaderMap).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${signedHeaderMap[k]}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${params.cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: targetUrl,
    headers: {
      ...signedHeaderMap,
      Authorization: authorization,
    },
  };
}

export function getLocalUploadDirectory(visibility: UploadVisibility = 'public'): string {
  // Stored outside app/ and public/ so files cannot execute as code
  return visibility === 'private'
    ? path.join(process.cwd(), 'storage', 'private-evidence')
    : path.join(process.cwd(), 'storage', 'uploads');
}

export async function storeUploadedImage(
  buf: Buffer,
  ext: 'jpg' | 'png' | 'webp',
  visibility: UploadVisibility = 'public',
  mime: string = `image/${ext === 'jpg' ? 'jpeg' : ext}`
): Promise<StoredImageResult> {
  const filename = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  const driver = getActiveStorageDriver();

  if (driver === 's3') {
    const cfg = getValidatedS3Config();
    const bucket = visibility === 'private' ? cfg.bucketPrivate : cfg.bucketPublic;
    const storageKey = `${visibility}/${filename}`;
    const signed = buildS3SignedRequest({
      method: 'PUT',
      cfg,
      bucket,
      objectKey: storageKey,
      payload: buf,
      contentType: mime,
    });
    const res = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(buf),
    });
    if (!res.ok) {
      logEvent({
        level: 'error',
        category: 'STORAGE',
        event: 'S3_UPLOAD_FAILED',
        message: 'S3-compatible object upload failed',
        details: { status: res.status, visibility },
      });
      throw new Error(`S3-compatible upload failed with status ${res.status}`);
    }
    return {
      filename,
      url: `/api/uploads/${filename}`,
      storageMode: 'S3_COMPATIBLE',
      storageDriver: 's3',
      storageKey,
      visibility,
    };
  }

  if (!isLocalDiskUploadPermitted()) {
    throw new Error(
      'Production storage is not configured. Configure STORAGE_DRIVER=s3 with S3/R2 credentials; local disk fallback is disabled in production.'
    );
  }

  const dir = getLocalUploadDirectory(visibility);
  await fs.mkdir(dir, { recursive: true });
  const fullPath = path.join(dir, filename);
  await fs.writeFile(fullPath, buf, { flag: 'wx' });

  return {
    filename,
    url: `/api/uploads/${filename}`,
    storageMode: 'LOCAL_DEV',
    storageDriver: 'local',
    storageKey: filename,
    visibility,
  };
}

export async function fetchStoredImage(
  filename: string,
  visibility: UploadVisibility = 'public',
  storageKey?: string
): Promise<Buffer | null> {
  if (!UPLOAD_FILENAME_PATTERN.test(filename)) return null;
  const driver = getActiveStorageDriver();

  if (driver === 's3') {
    const cfg = getValidatedS3Config();
    const bucket = visibility === 'private' ? cfg.bucketPrivate : cfg.bucketPublic;
    const objectKey = storageKey || `${visibility}/${filename}`;
    const signed = buildS3SignedRequest({
      method: 'GET',
      cfg,
      bucket,
      objectKey,
      payload: Buffer.alloc(0),
    });
    const res = await fetch(signed.url, { method: 'GET', headers: signed.headers });
    if (!res.ok) return null;
    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  }

  if (!isLocalDiskUploadPermitted()) return null;

  const tryDirs =
    visibility === 'private'
      ? [getLocalUploadDirectory('private'), getLocalUploadDirectory('public')]
      : [getLocalUploadDirectory('public'), getLocalUploadDirectory('private')];

  for (const dir of tryDirs) {
    const resolvedDir = path.resolve(dir);
    const resolvedPath = path.resolve(resolvedDir, filename);
    if (!resolvedPath.startsWith(resolvedDir + path.sep)) continue;
    const data = await fs.readFile(resolvedPath).catch(() => null);
    if (data) return data;
  }

  return null;
}

export async function deleteStoredImage(
  filename: string,
  visibility: UploadVisibility = 'public',
  storageKey?: string
): Promise<boolean> {
  if (!UPLOAD_FILENAME_PATTERN.test(filename)) return false;
  const driver = getActiveStorageDriver();

  if (driver === 's3') {
    try {
      const cfg = getValidatedS3Config();
      const bucket = visibility === 'private' ? cfg.bucketPrivate : cfg.bucketPublic;
      const objectKey = storageKey || `${visibility}/${filename}`;
      const signed = buildS3SignedRequest({
        method: 'DELETE',
        cfg,
        bucket,
        objectKey,
        payload: Buffer.alloc(0),
      });
      const res = await fetch(signed.url, { method: 'DELETE', headers: signed.headers });
      if (!res.ok && res.status !== 404) {
        logEvent({
          level: 'error',
          category: 'STORAGE',
          event: 'S3_DELETE_FAILED',
          message: 'S3-compatible object delete failed',
          details: { status: res.status, visibility },
        });
        return false;
      }
      return true;
    } catch (err: any) {
      logEvent({
        level: 'error',
        category: 'STORAGE',
        event: 'S3_DELETE_EXCEPTION',
        message: 'Failed to delete S3 object',
        details: { error: err?.message },
      });
      return false;
    }
  }

  if (!isLocalDiskUploadPermitted()) return false;

  const tryDirs =
    visibility === 'private'
      ? [getLocalUploadDirectory('private'), getLocalUploadDirectory('public')]
      : [getLocalUploadDirectory('public'), getLocalUploadDirectory('private')];

  let deleted = false;
  for (const dir of tryDirs) {
    const resolvedDir = path.resolve(dir);
    const resolvedPath = path.resolve(resolvedDir, filename);
    if (!resolvedPath.startsWith(resolvedDir + path.sep)) continue;
    try {
      await fs.unlink(resolvedPath);
      deleted = true;
    } catch {
      // ignore missing file in alternate dir
    }
  }
  return deleted;
}

export async function saveSafeLocalImage(buf: Buffer, ext: 'jpg' | 'png' | 'webp') {
  return storeUploadedImage(buf, ext, 'public');
}
