/**
 * Migration 004: Delivery Partner Verification Lifecycle & Legacy Mock KYC Quarantine (Phase 4 Stage B)
 *
 * - Dry-run by default; pass `--apply` to mutate records.
 * - Identifies legacy MockKYCProvider / unreviewed KYC records and creates PartnerProfile
 *   records quarantined at `PENDING_VERIFICATION` with `requiresManualLegacyReview: true`
 *   and `isDevelopmentMockVerification: true` when legacy mock KYC is detected.
 * - NEVER auto-promotes unverified or mock-verified legacy records to Stage B VERIFIED status.
 * - Preserves all historical orders, trips, route pools, earnings, and user roles.
 * - Initializes missing `reviewVersion: 0` on PartnerLocality documents cleanly.
 * - Idempotent across repeated runs (`MODIFIED_PROFILES=0, MODIFIED_KYC=0, MODIFIED_LOCALITIES=0`).
 */
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';

function parseArgValue(prefix: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function runMigration() {
  const apply = process.argv.includes('--apply');
  const uri = parseArgValue('--uri=') || MONGODB_URI;
  const usersColName = parseArgValue('--users-col=') || 'users';
  const kycColName = parseArgValue('--kyc-col=') || 'kycverifications';
  const locColName = parseArgValue('--loc-col=') || 'partnerlocalities';
  const profilesColName = parseArgValue('--profiles-col=') || 'partnerprofiles';

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const usersCol = db.collection(usersColName);
  const kycCol = db.collection(kycColName);
  const locCol = db.collection(locColName);
  const profilesCol = db.collection(profilesColName);

  try {
    const partnerUsers = await usersCol
      .find({ $or: [{ role: 'TRAVELLER' }, { roles: 'TRAVELLER' }] })
      .toArray();
    const kycs = await kycCol.find({}).toArray();
    const localities = await locCol.find({}).toArray();
    const existingProfiles = await profilesCol.find({}).toArray();

    const kycByPartner = new Map<string, any>(kycs.map((k: any) => [String(k.partnerId), k]));
    const locByPartner = new Map<string, any>(localities.map((l: any) => [String(l.partnerId), l]));
    const profileByPartner = new Map<string, any>(
      existingProfiles.map((p: any) => [String(p.partnerId), p])
    );

    const legacyMockFlags: string[] = [];
    let modifiedProfiles = 0;
    let modifiedKyc = 0;
    let modifiedLocalities = 0;

    // 1. Backfill / quarantine partner profiles for every user with TRAVELLER role or KYC record
    const allPartnerIds = Array.from(
      new Set([
        ...partnerUsers.map((u: any) => u._id.toString()),
        ...kycs.map((k: any) => String(k.partnerId)),
      ])
    );

    for (const pid of allPartnerIds) {
      const userDoc: any = partnerUsers.find((u: any) => u._id.toString() === pid) || null;
      const kycDoc: any = kycByPartner.get(pid) || null;
      const locDoc: any = locByPartner.get(pid) || null;
      const existingProfile = profileByPartner.get(pid);

      const isMockLegacy = Boolean(kycDoc && kycDoc.providerName === 'MockKYCProvider');
      if (isMockLegacy) {
        legacyMockFlags.push(
          `[LEGACY_MOCK_KYC] partnerId=${pid} kycStatus=${kycDoc.status} provider=${kycDoc.providerName}`
        );
      }

      if (!existingProfile) {
        // Legacy records never skip pilot manual checks: quarantine to PENDING_VERIFICATION (or REJECTED/SUSPENDED if explicitly flagged)
        const mappedStatus =
          kycDoc?.status === 'REJECTED'
            ? 'REJECTED'
            : kycDoc?.status === 'SUSPENDED'
            ? 'SUSPENDED'
            : 'PENDING_VERIFICATION';

        const now = new Date();
        if (apply) {
          await profilesCol.insertOne({
            partnerId: pid,
            verificationStatus: mappedStatus,
            fullName: userDoc?.name || 'Migrated Partner Applicant',
            email: (userDoc?.email || '').toLowerCase(),
            phone: userDoc?.phone || '',
            profilePhotoUrl: '',
            residentialAddress: locDoc?.localityName
              ? `${locDoc.localityName}, ${locDoc.city || ''}`
              : '',
            vehicleType: 'BICYCLE',
            requiresLicence: false,
            hasValidDrivingLicenceDeclared: false,
            hasVehicleEligibilityDeclared: false,
            maxPackageCapacity: 5,
            maxWeightKg: 15,
            preferredTravelAreas: locDoc?.city ? [locDoc.city] : [],
            supportingEvidenceUrls: [],
            age18PlusDeclared: false,
            age18PlusConfirmed: false,
            identityChecked: false,
            identityCheckMethod: '',
            identityCheckNote: '',
            contactVerified: false,
            contactVerificationMethod: '',
            contactVerificationNote: '',
            drivingLicenceChecked: false,
            vehicleDocsChecked: false,
            vehicleCheckNote: '',
            isDevelopmentMockVerification: isMockLegacy,
            requiresManualLegacyReview: true,
            reviewVersion: 0,
            submissionAttempts: kycDoc ? 1 : 0,
            submittedAt: kycDoc?.createdAt || now,
            decisionReason: isMockLegacy
              ? 'Quarantined from pre-Stage-B MockKYC record for manual Stage B review'
              : '',
            additionalInfoRequest: '',
            consentVersion: '',
            consentAcceptedAt: null,
            verificationHistory: [
              {
                status: mappedStatus,
                actorId: 'migration-004',
                actorEmail: 'migration-004@system.local',
                actorRole: 'SYSTEM',
                reason: isMockLegacy
                  ? 'Legacy MockKYC record requires manual admin verification before operational access'
                  : 'Backfilled from legacy partner record without auto-promotion',
                createdAt: now,
              },
            ],
            createdAt: kycDoc?.createdAt || now,
            updatedAt: now,
          });
        }
        modifiedProfiles++;
      }

      // 2. Quarantine any legacy MockKYC record marked VERIFIED so KYCVerificationModel cannot mislead
      if (
        kycDoc &&
        (kycDoc.status === 'PENDING' ||
          (kycDoc.status === 'VERIFIED' && kycDoc.providerName === 'MockKYCProvider' && !existingProfile?.identityChecked))
      ) {
        if (apply) {
          await kycCol.updateOne(
            { _id: kycDoc._id },
            {
              $set: {
                status: 'PENDING_VERIFICATION',
                rejectionReason:
                  kycDoc.status === 'VERIFIED'
                    ? 'Legacy MockKYC reset to PENDING_VERIFICATION for manual Stage B review'
                    : kycDoc.rejectionReason || null,
              },
            }
          );
        }
        modifiedKyc++;
      }
    }

    // 3. Ensure PartnerLocality has reviewVersion initialized cleanly
    for (const loc of localities) {
      if (typeof loc.reviewVersion !== 'number') {
        if (apply) {
          await locCol.updateOne({ _id: loc._id }, { $set: { reviewVersion: 0 } });
        }
        modifiedLocalities++;
      }
    }

    console.log(
      `=== MIGRATION 004 (partner verification lifecycle) MODE=${apply ? 'APPLY' : 'DRY_RUN'} ===`
    );
    for (const msg of legacyMockFlags) {
      console.log(msg);
    }
    if (!apply) {
      console.log(
        `PARTNERS_SCANNED=${allPartnerIds.length} LEGACY_MOCK_COUNT=${legacyMockFlags.length} PROPOSED_PROFILES=${modifiedProfiles} PROPOSED_KYC=${modifiedKyc} PROPOSED_LOCALITIES=${modifiedLocalities} ACTUAL_WRITES=0`
      );
    } else {
      console.log(
        `PARTNERS_SCANNED=${allPartnerIds.length} LEGACY_MOCK_COUNT=${legacyMockFlags.length} APPLIED_PROFILES=${modifiedProfiles} APPLIED_KYC=${modifiedKyc} APPLIED_LOCALITIES=${modifiedLocalities} MODIFIED_PROFILES=${modifiedProfiles} MODIFIED_KYC=${modifiedKyc} MODIFIED_LOCALITIES=${modifiedLocalities}`
      );
    }
  } finally {
    await mongoose.disconnect();
  }
}

runMigration().catch((err) => {
  console.error('Migration 004 error:', err);
  process.exit(1);
});
