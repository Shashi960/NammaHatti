/**
 * NammaPete — Centralized Brand Identity & Design Tokens
 * Single source of truth for brand naming, Kannada/English titles,
 * color palette, asset paths, and SEO metadata.
 */

export const BRAND_COLORS = {
  forestGreen: '#14532D',
  forestGreenHover: '#106038',
  forestGreenDark: '#0C3B1F',
  coastalTeal: '#087F8C',
  sunsetOrange: '#F97316',
  marigoldGold: '#F59E0B',
  warmCream: '#FFF8ED',
  primaryText: '#17251D',
  white: '#FFFFFF',
  borderSubtle: '#E2E8DF',
} as const;

export const BRAND_ASSETS = {
  logo: '/brand/nammapete-logo.png',
  logoTransparent: '/brand/nammapete-logo-transparent.png',
  icon: '/brand/nammapete-icon.png',
  favicon: '/brand/favicon.ico',
  appleTouchIcon: '/brand/apple-touch-icon.png',
  icon192: '/brand/icon-192.png',
  icon512: '/brand/icon-512.png',
  iconMaskable512: '/brand/icon-maskable-512.png',
} as const;

export const BRAND_IDENTITY = {
  officialName: 'NammaPete',
  displayNameEn: 'Namma Pete',
  displayNameKn: 'ನಮ್ಮ ಪೇಟೆ',
  taglineEn: 'Local Shops. Local Journeys. Local Connections.',
  taglineKn: 'ನಮ್ಮ ಊರು, ನಮ್ಮ ಅಂಗಡಿ, ನಮ್ಮ ಪೇಟೆ.',
  seoTitle: 'NammaPete — Your Local Marketplace',
  seoDescription:
    'Shop from trusted local stores and receive deliveries through verified local delivery partners. NammaPete connects your neighborhood through smarter, community-driven commerce.',
  roles: {
    customer: {
      en: 'Namma Pete',
      kn: 'ನಮ್ಮ ಪೇಟೆ',
    },
    business: {
      en: 'NammaPete Business',
      kn: 'ನಮ್ಮ ಪೇಟೆ ವ್ಯಾಪಾರ',
    },
    partner: {
      en: 'NammaPete Partner',
      kn: 'ನಮ್ಮ ಪೇಟೆ ವಿತರಣಾ ಪಾಲುದಾರ',
    },
    admin: {
      en: 'NammaPete Admin',
      kn: 'ನಮ್ಮ ಪೇಟೆ ನಿರ್ವಹಣೆ',
    },
  },
} as const;

export function getBrandName(): string {
  const envName = process.env.NEXT_PUBLIC_BRAND_NAME?.trim();
  if (!envName || /^(way ?basket|local ?mesh)$/i.test(envName)) {
    return BRAND_IDENTITY.displayNameEn;
  }
  return envName;
}
