/**
 * Bilingual English / Kannada / Transliteration normalization & alias expansion.
 * Never claims perfect transliteration; uses deterministic NFKC normalization and curated rural staples.
 */

const RURAL_STAPLE_ALIASES: Array<string[]> = [
  ['rice', 'ಅಕ್ಕಿ', 'akki', 'sona masoori'],
  ['coconut', 'ತೆಂಗಿನಕಾಯಿ', 'tenginakayi', 'thenginakayi', 'kobbari'],
  ['jaggery', 'ಬೆಲ್ಲ', 'bella'],
  ['onion', 'ಈರುಳ್ಳಿ', 'eerulli', 'irulli', 'ullagaddi'],
  ['cooking oil', 'ಅಡುಗೆ ಎಣ್ಣೆ', 'aduge enne', 'enne', 'oil'],
  ['toor dal', 'ತೊಗರಿ ಬೇಳೆ', 'togari bele', 'dal', 'bele'],
  ['milk', 'ಹಾಲು', 'haalu'],
  ['sugar', 'ಸಕ್ಕರೆ', 'sakkare'],
  ['salt', 'ಉಪ್ಪು', 'uppu'],
  ['potato', 'ಆಲೂಗಡ್ಡೆ', 'aalugadde', 'batate'],
  ['tomato', 'ಟೊಮೆಟೊ', 'tomato'],
  ['banana', 'ಬಾಳೆಹಣ್ಣು', 'balehannu'],
  ['turmeric', 'ಅರಿಶಿನ', 'arishina'],
  ['chilli', 'ಮೆಣಸಿನಕಾಯಿ', 'menasinakayi'],
  ['coffee', 'ಕಾಫಿ', 'kaafi'],
  ['tea', 'ಚಹಾ', 'chaha'],
  ['wheat', 'ಗೋಧಿ', 'godhi', 'atta'],
  ['ragi', 'ರಾಗಿ', 'ragi'],
];

export function normalizeSearchTerm(input: string): string {
  return String(input || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ');
}

export function expandBilingualSearchTokens(rawQuery: string): string[] {
  const normalized = normalizeSearchTerm(rawQuery);
  if (!normalized) return [];
  const lower = normalized.toLowerCase();
  const terms = new Set<string>([normalized]);

  for (const group of RURAL_STAPLE_ALIASES) {
    const matchesGroup = group.some((alias) => {
      const a = alias.toLowerCase();
      return lower === a || lower.includes(a) || a.includes(lower);
    });
    if (matchesGroup) {
      for (const alias of group) {
        terms.add(alias);
      }
    }
  }

  return Array.from(terms).slice(0, 8);
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on CSV export.
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
