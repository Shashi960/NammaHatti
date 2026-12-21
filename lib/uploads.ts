import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const UPLOAD_FILENAME_PATTERN = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export interface DetectedImageType {
  ext: 'jpg' | 'png' | 'webp';
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

/**
 * Validates real binary file headers rather than client MIME types or filename extensions.
 * Explicitly rejects SVG, HTML, scripts, PDFs, or disguised text payloads.
 */
export function detectSafeImageType(buf: Buffer): DetectedImageType | null {
  if (!buf || buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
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

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // WebP: RIFF....WEBP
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

export function isLocalDiskUploadPermitted(): boolean {
  return (
    process.env.NODE_ENV !== 'production' ||
    process.env.ALLOW_LOCAL_UPLOADS === 'true' ||
    process.env.ALLOW_HTTP_LOCAL === 'true'
  );
}

export function getLocalUploadDirectory(): string {
  // Stored outside app/ and public/ so files cannot be executed as Next.js routes or scripts
  return path.join(process.cwd(), 'storage', 'uploads');
}

export async function saveSafeLocalImage(buf: Buffer, ext: 'jpg' | 'png' | 'webp') {
  const dir = getLocalUploadDirectory();
  await fs.mkdir(dir, { recursive: true });
  const filename = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  const fullPath = path.join(dir, filename);
  await fs.writeFile(fullPath, buf, { flag: 'wx' });
  return {
    filename,
    url: `/api/uploads/${filename}`,
    storageMode: 'LOCAL_DEV' as const,
  };
}
