/**
 * WayBasket MongoDB Extended-JSON Backup Utility (`EJSON`)
 * Exports all collections losslessly (preserving ObjectId, Date, Binary) plus index definitions.
 *
 * Usage: npx tsx scripts/db-backup.ts [--out=<backupDir>]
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

async function run() {
  const outDir = path.resolve(parseArg('--out=', path.join(process.cwd(), 'backups', `backup-${Date.now()}`)));
  await fs.mkdir(outDir, { recursive: true });

  await mongoose.connect(DEFAULT_URI);
  const db = mongoose.connection.db!;
  const collections = await db.listCollections().toArray();

  const manifest: {
    createdAt: string;
    databaseName: string;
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
    const fileName = `${colName}.ejson.json`;
    await fs.writeFile(path.join(outDir, fileName), serialized, 'utf8');
    const sha256 = crypto.createHash('sha256').update(serialized, 'utf8').digest('hex');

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
    `BACKUP_OK DIR=${outDir} DB=${db.databaseName} COLLECTIONS=${manifest.collections.length}`
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Database backup failed:', err);
  process.exit(1);
});
