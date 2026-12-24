/**
 * Resets the database for clean real-life testing:
 * - Removes all demo/test users, shops, products, orders, trips, route pools, KYC, localities, and logs
 * - Preserves / initializes Category and BusinessRules reference collections
 * - Optionally provisions a clean Admin account when --admin-email and --admin-password are passed
 */
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { INITIAL_CATEGORIES } from '../lib/categories';
import { DEFAULT_BUSINESS_RULES } from '../types/businessRules';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { InventoryReservationModel } from '../models/InventoryReservation';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { KYCVerificationModel } from '../models/KYCVerification';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { NotificationModel } from '../models/Notification';
import { ReviewModel } from '../models/Review';
import { ProblemReportModel } from '../models/ProblemReport';
import { AdminActionModel } from '../models/AdminAction';
import { CategoryModel } from '../models/Category';
import { BusinessRulesModel } from '../models/BusinessRules';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';

function parseArg(flag: string): string {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return '';
}

async function resetClean() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run reset-clean with NODE_ENV=production.');
  }
  const isSafeLocalDemo =
    /demo|local|test/i.test(MONGODB_URI) &&
    (MONGODB_URI.includes('127.0.0.1') || MONGODB_URI.includes('localhost'));
  if (!isSafeLocalDemo && !process.argv.includes('--force-reset')) {
    throw new Error(
      `Refusing to wipe non-local/non-demo database (${MONGODB_URI}). Pass --force-reset only on explicit non-production targets.`
    );
  }
  await mongoose.connect(MONGODB_URI);
  console.log('Connected to MongoDB:', MONGODB_URI);

  await Promise.all([
    UserModel.deleteMany({}),
    ShopModel.deleteMany({}),
    ProductModel.deleteMany({}),
    OrderModel.deleteMany({}),
    CheckoutSessionModel.deleteMany({}),
    InventoryReservationModel.deleteMany({}),
    TravellerTripModel.deleteMany({}),
    RoutePoolModel.deleteMany({}),
    KYCVerificationModel.deleteMany({}),
    PartnerLocalityModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    ReviewModel.deleteMany({}),
    ProblemReportModel.deleteMany({}),
    AdminActionModel.deleteMany({}),
  ]);
  console.log('✓ Cleared all demo/transactional collections.');

  const catCount = await CategoryModel.countDocuments();
  if (catCount === 0) {
    await CategoryModel.insertMany(INITIAL_CATEGORIES);
    console.log(`✓ Initialized ${INITIAL_CATEGORIES.length} standard categories.`);
  } else {
    console.log(`✓ Preserved ${catCount} categories.`);
  }

  const rulesCount = await BusinessRulesModel.countDocuments();
  if (rulesCount === 0) {
    await BusinessRulesModel.create(DEFAULT_BUSINESS_RULES);
    console.log('✓ Initialized default BusinessRules configuration.');
  } else {
    console.log('✓ Preserved BusinessRules configuration.');
  }

  const adminEmail = parseArg('--admin-email').toLowerCase().trim();
  const adminPassword = parseArg('--admin-password');
  const adminName = parseArg('--admin-name') || 'WayBasket Admin';

  if (adminEmail && adminPassword) {
    const passwordHash = await hashPassword(adminPassword);
    await UserModel.create({
      name: adminName,
      email: adminEmail,
      passwordHash,
      phone: '+91 9000000000',
      role: 'ADMIN',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    console.log(`✓ Provisioned clean Admin account: ${adminEmail}`);
  }

  await mongoose.disconnect();
  console.log('✓ Database ready for real-life testing.');
}

resetClean().catch(async (err) => {
  console.error('Reset failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
