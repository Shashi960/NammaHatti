import { getBrandConfig } from './config';
import { PackageLabelData } from '@/types/package';
import { generateQrSvgMarkup } from './qrSvg';

/**
 * Builds an opaque QR lookup payload containing ONLY the physical package ID.
 * NEVER embeds pickup PINs, delivery PINs, customer phones, or exact residential addresses.
 */
export function buildPackageQrPayload(packageId: string): string {
  return `nammapete:pkg:${String(packageId || '').trim()}`;
}

export function extractPackageIdFromQrOrManual(input: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (raw.startsWith('nammapete:pkg:')) {
    return raw.slice('nammapete:pkg:'.length).trim();
  }
  if (raw.startsWith('waybasket:pkg:')) {
    return raw.slice('waybasket:pkg:'.length).trim();
  }
  const urlMatch = raw.match(/packageId=([A-Za-z0-9_-]+)/);
  if (urlMatch) return urlMatch[1];
  return raw;
}

/**
 * Safe label payload DTO for printing and scanning.
 * Explicitly omits customer phone, street address, exact coordinates, pickup PIN, and delivery PIN.
 */
export function toPackageLabelDTO(pkg: any): PackageLabelData {
  const brand = getBrandConfig();
  const loc = pkg.destinationLocality || {};
  const itemCount = Array.isArray(pkg.itemSummary)
    ? pkg.itemSummary.reduce((acc: number, it: any) => acc + (Number(it.quantity) || 0), 0)
    : 0;

  return {
    brandName: brand.name,
    packageId: pkg.packageId,
    checkoutCode: pkg.checkoutCode || pkg.orderNumber,
    shopOrderCode: pkg.shopOrderCode || pkg.orderNumber,
    orderNumber: pkg.orderNumber,
    shopId: String(pkg.shopId || ''),
    shopName: String(pkg.shopName || 'Verified Shop'),
    sequenceNumber: Number(pkg.sequenceNumber) || 1,
    totalOrderPackages: Number(pkg.totalOrderPackages) || 1,
    destinationLocality: {
      city: String(loc.city || 'Destination Area'),
      district: String(loc.district || ''),
      state: String(loc.state || ''),
      postalCode: String(loc.postalCode || ''),
    },
    custodyState: pkg.custodyState,
    weightKg: Number(pkg.weightKg) || 0.5,
    itemCount,
    qrPayload: buildPackageQrPayload(pkg.packageId),
  };
}

export function renderPackageLabelQrSvg(packageId: string, pxSize = 180): string {
  return generateQrSvgMarkup(buildPackageQrPayload(packageId), pxSize);
}
