import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCStatus, PartnerLocality, KYCVerification } from '@/types/traveller';
import { haversineDistanceKm } from './MapService';

export interface IKYCService {
  initiateKYC(partnerId: string, documentType: string): Promise<KYCVerification>;
  verifyPartner(partnerId: string, reviewedBy: string): Promise<KYCVerification>;
  rejectPartner(partnerId: string, reason: string, reviewedBy: string): Promise<KYCVerification>;
  getVerificationStatus(partnerId: string): Promise<{ isVerified: boolean; status: KYCStatus }>;
  requestLocalityChange(params: {
    partnerId: string;
    localityName: string;
    city: string;
    district?: string;
    state?: string;
    postalCode: string;
    latitude: number;
    longitude: number;
    radiusKm?: number;
    reason?: string;
  }): Promise<PartnerLocality>;
  setPartnerLocality(params: {
    partnerId: string;
    localityName: string;
    city: string;
    district?: string;
    state?: string;
    postalCode: string;
    latitude: number;
    longitude: number;
    radiusKm?: number;
    verifiedBy: string;
    reason?: string;
  }): Promise<PartnerLocality>;
}

export class MockKYCService implements IKYCService {
  async initiateKYC(partnerId: string, documentType: string = 'GOVERNMENT_ID'): Promise<KYCVerification> {
    const refId = `MOCK-KYC-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const verification = await KYCVerificationModel.findOneAndUpdate(
      { partnerId },
      {
        partnerId,
        status: 'PENDING',
        providerName: 'MockKYCProvider',
        providerReferenceId: refId,
        documentType,
        verifiedAt: null,
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    return verification as unknown as KYCVerification;
  }

  async verifyPartner(partnerId: string, reviewedBy: string): Promise<KYCVerification> {
    const verification = await KYCVerificationModel.findOneAndUpdate(
      { partnerId },
      {
        status: 'VERIFIED',
        verifiedAt: new Date(),
        reviewedBy,
        rejectionReason: null,
      },
      { returnDocument: 'after' }
    ).lean();

    if (!verification) {
      throw new Error(`KYC record not found for partner ${partnerId}`);
    }

    // If partner had an initial PENDING_VERIFICATION locality, promote it upon admin KYC approval
    const loc = await PartnerLocalityModel.findOne({ partnerId });
    if (loc && loc.verificationStatus === 'PENDING_VERIFICATION') {
      loc.verificationStatus = 'ADMIN_APPROVED';
      loc.verifiedAt = new Date();
      loc.verifiedBy = reviewedBy;
      await loc.save();
    }

    return verification as unknown as KYCVerification;
  }

  async rejectPartner(partnerId: string, reason: string, reviewedBy: string): Promise<KYCVerification> {
    const verification = await KYCVerificationModel.findOneAndUpdate(
      { partnerId },
      {
        status: 'REJECTED',
        rejectionReason: reason,
        reviewedBy,
      },
      { returnDocument: 'after' }
    ).lean();

    if (!verification) {
      throw new Error(`KYC record not found for partner ${partnerId}`);
    }

    return verification as unknown as KYCVerification;
  }

  async getVerificationStatus(partnerId: string): Promise<{ isVerified: boolean; status: KYCStatus }> {
    const record: any = await KYCVerificationModel.findOne({ partnerId }).lean();
    if (!record) {
      return { isVerified: false, status: 'PENDING' };
    }
    return {
      isVerified: record.status === 'VERIFIED',
      status: record.status as KYCStatus,
    };
  }

  /**
   * Travellers may submit or request a locality change, which enters PENDING_VERIFICATION
   * and NEVER overwrites an already-approved verified locality until an Admin approves it.
   */
  async requestLocalityChange(params: {
    partnerId: string;
    localityName: string;
    city: string;
    district?: string;
    state?: string;
    postalCode: string;
    latitude: number;
    longitude: number;
    radiusKm?: number;
    reason?: string;
  }): Promise<PartnerLocality> {
    const effectiveRadius = Math.min(Math.max(params.radiusKm || 5, 1), 7);
    const centroid = {
      latitude: params.latitude,
      longitude: params.longitude,
      geoJSON: {
        type: 'Point' as const,
        coordinates: [params.longitude, params.latitude] as [number, number],
      },
    };

    const existing = await PartnerLocalityModel.findOne({ partnerId: params.partnerId });

    if (existing) {
      if (existing.verificationStatus === 'ADMIN_APPROVED') {
        // Retain active approved locality while queuing change request for admin review
        existing.pendingChange = {
          localityName: params.localityName,
          city: params.city,
          district: params.district || '',
          state: params.state || '',
          postalCode: params.postalCode,
          centroid,
          radiusKm: effectiveRadius,
          status: 'PENDING_VERIFICATION',
          requestedAt: new Date(),
          reason: params.reason || 'Partner requested locality change',
        };
        await existing.save();
        return existing.toObject() as PartnerLocality;
      }

      // Not yet admin-approved: update pending submission in place
      existing.localityName = params.localityName;
      existing.city = params.city;
      existing.district = params.district || '';
      existing.state = params.state || '';
      existing.postalCode = params.postalCode;
      existing.centroid = centroid;
      existing.radiusKm = effectiveRadius;
      existing.verificationStatus = 'PENDING_VERIFICATION';
      await existing.save();
      return existing.toObject() as PartnerLocality;
    }

    const created = await PartnerLocalityModel.create({
      partnerId: params.partnerId,
      localityName: params.localityName,
      city: params.city,
      district: params.district || '',
      state: params.state || '',
      postalCode: params.postalCode,
      centroid,
      radiusKm: effectiveRadius,
      verificationStatus: 'PENDING_VERIFICATION',
      verifiedBy: 'pending-admin',
      pendingChange: null,
      history: [],
    });

    return created.toObject() as PartnerLocality;
  }

  /**
   * Authoritative Admin-approved locality update. Archives previous approved locality in history.
   */
  async setPartnerLocality(params: {
    partnerId: string;
    localityName: string;
    city: string;
    district?: string;
    state?: string;
    postalCode: string;
    latitude: number;
    longitude: number;
    radiusKm?: number;
    verifiedBy: string;
    reason?: string;
  }): Promise<PartnerLocality> {
    const effectiveRadius = Math.min(Math.max(params.radiusKm || 5, 1), 7);
    const existing = await PartnerLocalityModel.findOne({ partnerId: params.partnerId });

    if (existing) {
      if (existing.verificationStatus === 'ADMIN_APPROVED') {
        existing.history.push({
          localityName: existing.localityName,
          city: existing.city,
          centroid: existing.centroid,
          radiusKm: existing.radiusKm,
          changedAt: new Date(),
          changedBy: params.verifiedBy,
          reason: params.reason || 'Locality updated with admin re-verification',
        });
      }

      existing.localityName = params.localityName;
      existing.city = params.city;
      existing.district = params.district || '';
      existing.state = params.state || '';
      existing.postalCode = params.postalCode;
      existing.centroid = {
        latitude: params.latitude,
        longitude: params.longitude,
        geoJSON: {
          type: 'Point',
          coordinates: [params.longitude, params.latitude],
        },
      };
      existing.radiusKm = effectiveRadius;
      existing.verificationStatus = 'ADMIN_APPROVED';
      existing.verifiedAt = new Date();
      existing.verifiedBy = params.verifiedBy;
      existing.pendingChange = null;

      await existing.save();
      return existing.toObject() as PartnerLocality;
    }

    const created = await PartnerLocalityModel.create({
      partnerId: params.partnerId,
      localityName: params.localityName,
      city: params.city,
      district: params.district || '',
      state: params.state || '',
      postalCode: params.postalCode,
      centroid: {
        latitude: params.latitude,
        longitude: params.longitude,
        geoJSON: {
          type: 'Point',
          coordinates: [params.longitude, params.latitude],
        },
      },
      radiusKm: effectiveRadius,
      verificationStatus: 'ADMIN_APPROVED',
      verifiedAt: new Date(),
      verifiedBy: params.verifiedBy,
      pendingChange: null,
      history: [],
    });

    return created.toObject() as PartnerLocality;
  }
}

/**
 * Single replaceable function for partner locality eligibility.
 * Measures distance between partner's verified residential locality centroid and the customer delivery location.
 * Pickup shop does NOT need to be inside the partner's residential locality.
 */
export function isOrderWithinPartnerLocality(
  orderDeliveryLocation: { latitude: number; longitude: number },
  partnerLocality: { centroid: { latitude: number; longitude: number }; radiusKm: number }
): boolean {
  const effectiveRadius = Math.min(Math.max(partnerLocality.radiusKm || 5, 1), 7);
  const dist = haversineDistanceKm(
    partnerLocality.centroid.latitude,
    partnerLocality.centroid.longitude,
    orderDeliveryLocation.latitude,
    orderDeliveryLocation.longitude
  );

  return dist <= effectiveRadius;
}

export const kycService = new MockKYCService();
