import fs from 'fs/promises';
import path from 'path';
import { connectDB } from '@/lib/mongodb';
import { UploadAssetModel } from '@/models/UploadAsset';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import {
  deleteStoredImage,
  getLocalUploadDirectory,
  isLocalDiskUploadPermitted,
  UPLOAD_FILENAME_PATTERN,
} from '@/lib/uploads';
import { logEvent } from '@/lib/logger';

export interface OrphanCleanupReport {
  mode: 'DRY_RUN' | 'APPLIED';
  referencedCount: number;
  orphanAssetCandidates: Array<{
    filename: string;
    visibility: 'public' | 'private';
    sizeBytes: number;
  }>;
  orphanDiskFiles: string[];
  deletedAssetCount: number;
  deletedDiskFileCount: number;
  freedBytes: number;
}

function extractFilenameFromUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  const match = url.match(/([a-f0-9]{32}\.(?:jpg|png|webp))$/i);
  return match ? match[1] : null;
}

export async function cleanupOrphanedUploads(options?: {
  apply?: boolean;
  minAgeMinutes?: number;
}): Promise<OrphanCleanupReport> {
  const apply = options?.apply === true;
  const minAgeMinutes = Math.max(0, options?.minAgeMinutes ?? 60);
  const cutoff = new Date(Date.now() - minAgeMinutes * 60 * 1000);

  await connectDB();

  const [shops, products, profiles, assets] = await Promise.all([
    ShopModel.find({}, 'shopfrontImages').lean(),
    ProductModel.find({}, 'images').lean(),
    PartnerProfileModel.find({}, 'profilePhotoUrl').lean(),
    UploadAssetModel.find({}).lean(),
  ]);

  const referenced = new Set<string>();
  for (const s of shops as any[]) {
    for (const u of s.shopfrontImages || []) {
      const f = extractFilenameFromUrl(u);
      if (f) referenced.add(f);
    }
  }
  for (const p of products as any[]) {
    for (const u of p.images || []) {
      const f = extractFilenameFromUrl(u);
      if (f) referenced.add(f);
    }
  }
  for (const pr of profiles as any[]) {
    const f = extractFilenameFromUrl(pr.profilePhotoUrl);
    if (f) referenced.add(f);
  }

  const assetFilenames = new Set<string>(assets.map((a: any) => a.filename));
  const orphanAssetCandidates: OrphanCleanupReport['orphanAssetCandidates'] = [];
  let freedBytes = 0;
  let deletedAssetCount = 0;

  for (const asset of assets as any[]) {
    const createdAt = asset.createdAt ? new Date(asset.createdAt) : new Date(0);
    if (createdAt > cutoff) continue;
    if (referenced.has(asset.filename)) continue;

    orphanAssetCandidates.push({
      filename: asset.filename,
      visibility: asset.visibility === 'private' ? 'private' : 'public',
      sizeBytes: asset.sizeBytes || 0,
    });

    if (apply) {
      await deleteStoredImage(
        asset.filename,
        asset.visibility === 'private' ? 'private' : 'public',
        asset.storageKey
      );
      await UploadAssetModel.deleteOne({ _id: asset._id });
      deletedAssetCount += 1;
      freedBytes += asset.sizeBytes || 0;
    }
  }

  const orphanDiskFiles: string[] = [];
  let deletedDiskFileCount = 0;

  if (isLocalDiskUploadPermitted()) {
    for (const vis of ['public', 'private'] as const) {
      const dir = getLocalUploadDirectory(vis);
      const entries = await fs.readdir(dir).catch(() => []);
      for (const name of entries) {
        if (!UPLOAD_FILENAME_PATTERN.test(name)) continue;
        if (assetFilenames.has(name) || referenced.has(name)) continue;
        const fullPath = path.join(dir, name);
        const stat = await fs.stat(fullPath).catch(() => null);
        if (!stat || stat.mtime > cutoff) continue;

        orphanDiskFiles.push(path.join(vis, name));
        if (apply) {
          await fs.unlink(fullPath).catch(() => undefined);
          deletedDiskFileCount += 1;
          freedBytes += stat.size || 0;
        }
      }
    }
  }

  if (apply && (deletedAssetCount > 0 || deletedDiskFileCount > 0)) {
    logEvent({
      level: 'info',
      category: 'STORAGE',
      event: 'ORPHAN_UPLOADS_CLEANED',
      message: 'Orphaned uploads cleaned up',
      details: { deletedAssetCount, deletedDiskFileCount, freedBytes },
    });
  }

  return {
    mode: apply ? 'APPLIED' : 'DRY_RUN',
    referencedCount: referenced.size,
    orphanAssetCandidates,
    orphanDiskFiles,
    deletedAssetCount,
    deletedDiskFileCount,
    freedBytes,
  };
}
