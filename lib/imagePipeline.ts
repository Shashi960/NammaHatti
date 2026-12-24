import crypto from 'crypto';
import sharp from 'sharp';
import { detectSafeImageType, storeUploadedImage, StoredImageResult } from '@/lib/uploads';

export const MAX_ASSISTED_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_DECODED_PIXELS = 40_000_000; // 40 MP safety cap

export interface ProcessedImageBundle {
  main: StoredImageResult;
  thumbnail: StoredImageResult;
  sha256: string;
  originalBytes: number;
  compressedBytes: number;
  thumbnailBytes: number;
  width: number;
  height: number;
}

/**
 * Validates magic bytes + decoded pixel limits, strips EXIF/GPS metadata,
 * compresses to WebP (<=1280x1280, quality 80), and generates a 320x320 thumbnail.
 */
export async function processAndStoreReferenceImage(
  rawBuffer: Buffer,
  visibility: 'private' | 'public' = 'private'
): Promise<ProcessedImageBundle> {
  if (!rawBuffer || rawBuffer.length === 0) {
    throw new Error('Empty image buffer');
  }
  if (rawBuffer.length > MAX_ASSISTED_UPLOAD_BYTES) {
    throw new Error('Image exceeds maximum 10 MB upload size');
  }
  const detected = detectSafeImageType(rawBuffer);
  if (!detected) {
    throw new Error('Unsupported or invalid image signature (only JPEG, PNG, WebP allowed)');
  }

  const sha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');

  // Decode safely with pixel cap; .rotate() normalizes orientation while dropping all EXIF/GPS tags
  const mainImg = sharp(rawBuffer, { limitInputPixels: MAX_DECODED_PIXELS })
    .rotate()
    .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 });

  const { data: compressedBuf, info: mainInfo } = await mainImg.toBuffer({ resolveWithObject: true });

  const thumbBuf = await sharp(rawBuffer, { limitInputPixels: MAX_DECODED_PIXELS })
    .rotate()
    .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();

  const [main, thumbnail] = await Promise.all([
    storeUploadedImage(compressedBuf, 'webp', visibility, 'image/webp'),
    storeUploadedImage(thumbBuf, 'webp', visibility, 'image/webp'),
  ]);

  return {
    main,
    thumbnail,
    sha256,
    originalBytes: rawBuffer.length,
    compressedBytes: compressedBuf.length,
    thumbnailBytes: thumbBuf.length,
    width: mainInfo.width,
    height: mainInfo.height,
  };
}
