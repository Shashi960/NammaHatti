const RESTRICTED_TERMS = [
  'prescription medicine',
  'schedule h',
  'antibiotic',
  'narcotic',
  'liquor',
  'alcohol',
  'beer',
  'whisky',
  'cigarette',
  'tobacco',
  'vape',
  'firecracker',
  'explosive',
  'weapon',
  'ammunition',
  'pesticide concentrate',
];

export function checkRestrictedProductPolicy(text: string): { restricted: boolean; reason?: string } {
  const norm = (text || '').toLowerCase();
  for (const term of RESTRICTED_TERMS) {
    if (norm.includes(term)) {
      return {
        restricted: true,
        reason: `Item matches restricted/regulated product policy ("${term}") and cannot be ordered through assisted shopping.`,
      };
    }
  }
  return { restricted: false };
}
