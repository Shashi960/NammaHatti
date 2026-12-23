import mongoose, { ClientSession } from 'mongoose';
import {
  getDatabasePoolConfig,
  requireDbTransactions,
  validateProductionEnvironment,
} from './config';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  supportsTransactions: boolean | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache || {
  conn: null,
  promise: null,
  supportsTransactions: null,
};

if (!global.mongooseCache) {
  global.mongooseCache = cached;
}

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn) {
    return cached.conn;
  }
  if (mongoose.connection.readyState === 1) {
    cached.conn = mongoose;
    return cached.conn;
  }

  validateProductionEnvironment();

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';
  const pool = getDatabasePoolConfig();

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      maxPoolSize: pool.maxPoolSize,
      minPoolSize: pool.minPoolSize,
      serverSelectionTimeoutMS: pool.serverSelectionTimeoutMS,
      socketTimeoutMS: pool.socketTimeoutMS,
    };

    cached.promise = mongoose.connect(mongoUri, opts).then((mongooseInstance) => {
      return mongooseInstance;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export async function isTransactionSupported(): Promise<boolean> {
  if (cached.supportsTransactions !== null) {
    return cached.supportsTransactions;
  }
  const conn = await connectDB();
  try {
    const admin = conn.connection.db?.admin();
    if (!admin) {
      cached.supportsTransactions = false;
      return false;
    }
    const info = await admin.command({ hello: 1 });
    cached.supportsTransactions = Boolean(info.setName || info.msg === 'isdbgrid');
    return cached.supportsTransactions;
  } catch {
    cached.supportsTransactions = false;
    return false;
  }
}

/**
 * Executes `work` inside a MongoDB ACID transaction when connected to a replica set or mongos.
 * In local standalone dev (when REQUIRE_DB_TRANSACTIONS is not true), runs without a session so callers
 * can rely on atomic conditional MongoDB operators plus compensating rollbacks.
 */
export async function runWithTransaction<T>(
  work: (session: ClientSession | null) => Promise<T>
): Promise<{ result: T; transactional: boolean }> {
  await connectDB();
  const txSupported = await isTransactionSupported();

  if (!txSupported) {
    if (requireDbTransactions()) {
      throw new Error(
        'MongoDB replica set is required for ACID transactions (REQUIRE_DB_TRANSACTIONS=true).'
      );
    }
    const result = await work(null);
    return { result, transactional: false };
  }

  const session = await mongoose.startSession();
  try {
    let txResult!: T;
    await session.withTransaction(
      async () => {
        txResult = await work(session);
      },
      {
        readConcern: { level: 'majority' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      }
    );
    return { result: txResult, transactional: true };
  } finally {
    await session.endSession();
  }
}
