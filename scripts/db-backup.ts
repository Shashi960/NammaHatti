/**
 * WayBasket MongoDB Extended-JSON Backup Utility (`EJSON`)
 * Exports all collections losslessly (preserving ObjectId, Date, Binary) plus index definitions.
 * Supports AES-256-GCM authenticated encryption at rest via `BACKUP_ENCRYPTION_KEY`.
 *
 * Usage: npx tsx scripts/db-backup.ts [--out=<backupDir>] [--allow-unencrypted]
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { EJSON } from 'bson';

const DEFAULT_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

function parseArg(prefix: string, fallback: string): string {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

function deriveAes256Key(passphrase: string): Buffer {
  if (/^[a-f0-9]{64}$/i.test(passphrase)) {
    return Buffer.from(passphrase, 'hex');
  }
  return crypto.createHash('sha256').update(passphrase, 'utf8').digest();
}

function encryptBackupPayload(plaintextUtf8: string, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintextUtf8, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('WBENC1', 'ascii'), iv, authTag, ciphertext]);
}

async function run() {
  const outDir = path.resolve(parseArg('--out=', path.join(process.cwd(), 'backups', `backup-${Date.now()}`)));
  const allowUnencrypted = process.argv.includes('--allow-unencrypted');
  const rawKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();

  if (rawKey && rawKey.length < 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters when provided.');
  }
  if (!rawKey && process.env.NODE_ENV === 'production' && !allowUnencrypted) {
    throw new Error(
      'Production database backups require BACKUP_ENCRYPTION_KEY (AES-256-GCM). Pass --allow-unencrypted only if writing to pre-encrypted storage.'
    );
  }

  const encryptionKey = rawKey ? deriveAes256Key(rawKey) : null;
  await fs.mkdir(outDir, { recursive: true });

  await mongoose.connect(DEFAULT_URI);
  const db = mongoose.connection.db!;
  const collections = await db.listCollections().toArray();

  const manifest: {
    createdAt: string;
    databaseName: string;
    encrypted: boolean;
    cipher: string;
    collections: Array<{
      name: string;
      documentCount: number;
      indexCount: number;
      sha256: string;
      file: string;
    }>;
  } = {
    createdAt: new Date().toISOString(),
    databaseName: db.databaseName,
    encrypted: Boolean(encryptionKey),
    cipher: encryptionKey ? 'aes-256-gcm' : 'none',
    collections: [],
  };

  const indexesByCol: Record<string, any[]> = {};

  for (const colInfo of collections) {
    const colName = colInfo.name;
    if (colName.startsWith('system.')) continue;

    const col = db.collection(colName);
    const docs = await col.find({}).toArray();
    const idxs = await col.indexes().catch(() => []);
    indexesByCol[colName] = idxs.filter((ix: any) => ix.name !== '_id_');

    const serialized = EJSON.stringify(docs, undefined, 2);
    const fileName = encryptionKey ? `${colName}.ejson.enc` : `${colName}.ejson.json`;
    const fileBytes: Buffer = encryptionKey
      ? encryptBackupPayload(serialized, encryptionKey)
      : Buffer.from(serialized, 'utf8');

    await fs.writeFile(path.join(outDir, fileName), fileBytes);
    const sha256 = crypto.createHash('sha256').update(fileBytes).digest('hex');

    manifest.collections.push({
      name: colName,
      documentCount: docs.length,
      indexCount: indexesByCol[colName].length,
      sha256,
      file: fileName,
    });
  }

  await fs.writeFile(
    path.join(outDir, 'indexes.ejson.json'),
    EJSON.stringify(indexesByCol, undefined, 2),
    'utf8'
  );
  await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  console.log(
    `BACKUP_OK DIR=${outDir} DB=${db.databaseName} ENCRYPTED=${manifest.encrypted} COLLECTIONS=${manifest.collections.length}`
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Database backup failed:', err);
  process.exit(1);
});
