/**
 * Exact integer-paise monetary arithmetic helpers.
 * 1 INR = 100 Paise. All calculations stay in integer paise to avoid IEEE-754 drift.
 */

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new Error('Invalid monetary amount');
  }
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) {
    throw new Error('Invalid paise amount');
  }
  return Math.round(paise) / 100;
}

export function computePercentagePaise(amountPaise: number, percent: number): number {
  if (!Number.isFinite(amountPaise) || !Number.isFinite(percent)) {
    throw new Error('Invalid inputs for percentage calculation');
  }
  return Math.round((amountPaise * percent) / 100);
}

export function formatRupeesFromPaise(paise: number): string {
  const val = fromPaise(paise);
  return Number.isInteger(val) ? `₹${val}` : `₹${val.toFixed(2)}`;
}
