/**
 * Controlled CLI provisioning script for ADMIN accounts.
 * Usage:
 *   npx tsx scripts/create-admin.ts --email admin@waybasket.in --name "Lead Admin" --password "StrongPassword123!"
 */
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';

function parseArg(flag: string): string {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return '';
}

async function createAdmin() {
  const email = (parseArg('--email') || process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const name = (parseArg('--name') || process.env.ADMIN_NAME || 'WayBasket Admin').trim();
  const password = parseArg('--password') || process.env.ADMIN_PASSWORD || '';
  const phone = (parseArg('--phone') || '+91 9000000000').trim();

  if (!email || !password || password.length < 10) {
    console.error('Usage: npx tsx scripts/create-admin.ts --email <email> --password <min-10-chars> [--name <name>]');
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI);

  const existing = await UserModel.findOne({ email });
  if (existing) {
    console.error(`Error: Account with email "${email}" already exists (role: ${existing.role}).`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const admin = await UserModel.create({
    name,
    email,
    passwordHash,
    phone,
    role: 'ADMIN',
    activeRole: 'ADMIN',
    roles: ['ADMIN'],
    status: 'ACTIVE',
    tokenVersion: 0,
  });

  console.log(`✓ Admin account provisioned safely: ${admin.email} (id: ${admin._id.toString()})`);
  await mongoose.disconnect();
}

createAdmin().catch(async (err) => {
  console.error('Admin provisioning error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
