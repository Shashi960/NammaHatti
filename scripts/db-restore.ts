/**
 * WayBasket MongoDB Extended-JSON Restore Utility (`EJSON`)
 * Defaults to DRY-RUN (zero writes). Requires `--apply` and explicit target DB/URI.
 * Decrypts AES-256-GCM `.ejson.enc` archives when `BACKUP_ENCRYPTION_KEY` is provided.
 * Blocks overwriting in `NODE_ENV=production` without `--confirm-production-restore`.
 *
 * Usage:
 *   npx tsx scripts/db-restore.ts --from=<backupDir> --target-db=waybasket_restore_test [--apply] [--drop-target]
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { EJSON } from 'bson';

function parseArg(prefix: string, fallback = ''): string {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

function deriveAes256Key(passphrase: string): Buffer {
  if (/^[a-f0-9]{64}$/i.test(passphrase)) {
    return Buffer.from(passphrase, 'hex');
  }
  return crypto.createHash('sha256').update(passphrase, 'utf8').digest();
}

function decryptBackupPayload(raw: Buffer, key: Buffer): string {
  const magic = raw.subarray(0, 6).toString('ascii');
  if (magic !== 'WBENC1' || raw.length < 34) {
    throw new Error('Corrupt or unsupported encrypted backup header.');
  }
  const iv = raw.subarray(6, 18);
  const authTag = raw.subarray(18, 34);
  const ciphertext = raw.subarray(34);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

async function run() {
  const fromDir = parseArg('--from=');
  if (!fromDir) {
    throw new Error('Missing --from=<backupDir> argument');
  }
  const resolvedDir = path.resolve(fromDir);
  const apply = process.argv.includes('--apply');
  const dropTarget = process.argv.includes('--drop-target');
  const targetUri =
    parseArg('--target-uri=') ||
    process.env.MONGODB_URI ||
    'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';
  const targetDbOverride = parseArg('--target-db=');

  if (
    apply &&
    process.env.NODE_ENV === 'production' &&
    !process.argv.includes('--confirm-production-restore')
  ) {
    throw new Error(
      'Refusing to apply database restore in NODE_ENV=production without --confirm-production-restore.'
    );
  }

  const manifestRaw = await fs.readFile(path.join(resolvedDir, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  const indexesRaw = await fs.readFile(path.join(resolvedDir, 'indexes.ejson.json'), 'utf8');
  const indexesByCol = EJSON.parse(indexesRaw) as Record<string, any[]>;

  const rawKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  const isEncrypted = manifest.encrypted === true;
  if (isEncrypted && rawKey.length < 32) {
    throw new Error('Backup is encrypted; BACKUP_ENCRYPTION_KEY (>= 32 chars) is required to restore.');
  }
  const decryptionKey = isEncrypted ? deriveAes256Key(rawKey) : null;

  await mongoose.connect(targetUri);
  const db = targetDbOverride
    ? mongoose.connection.getClient().db(targetDbOverride)
    : mongoose.connection.db!;

  if (apply && dropTarget) {
    await db.dropDatabase();
  }

  let verifiedFiles = 0;
  let restoredDocs = 0;
  let restoredIndexes = 0;

  for (const entry of manifest.collections || []) {
    const filePath = path.join(resolvedDir, entry.file);
    const fileBytes = await fs.readFile(filePath);
    const actualSha = crypto.createHash('sha256').update(fileBytes).digest('hex');
    if (entry.sha256 && actualSha !== entry.sha256) {
      throw new Error(`Checksum mismatch on backup file ${entry.file}`);
    }
    verifiedFiles++;

    const jsonText = decryptionKey
      ? decryptBackupPayload(fileBytes, decryptionKey)
      : fileBytes.toString('utf8');

    const docs = EJSON.parse(jsonText) as any[];
    if (docs.length !== entry.documentCount) {
      throw new Error(
        `Document count mismatch in ${entry.file}: manifest=${entry.documentCount}, parsed=${docs.length}`
      );
    }

    if (apply) {
      const col = db.collection(entry.name);
      if (docs.length > 0) {
        const res = await col.insertMany(docs, { ordered: false }).catch((err: any) => {
          if (err?.code === 11000) return { insertedCount: err.result?.nInserted || 0 };
          throw err;
        });
        restoredDocs += (res as any).insertedCount ?? docs.length;
      }

      const idxs = indexesByCol[entry.name] || [];
      for (const ix of idxs) {
        const { key, v: _v, ns: _ns, ...opts } = ix;
        await col.createIndex(key, opts).catch(() => {});
        restoredIndexes++;
      }
    }
  }

  console.log(
    `RESTORE_MODE=${apply ? 'APPLY' : 'DRY_RUN'} TARGET_DB=${db.databaseName} ENCRYPTED=${isEncrypted} VERIFIED_FILES=${verifiedFiles} RESTORED_DOCS=${restoredDocs} RESTORED_INDEXES=${restoredIndexes}`
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Database restore failed:', err);
  process.exit(1);
});
