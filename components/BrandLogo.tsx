'use client';

import React from 'react';
import { BRAND_ASSETS, BRAND_IDENTITY, getBrandName } from '@/lib/brand';

export interface BrandLogoProps {
  role?: 'customer' | 'business' | 'partner' | 'admin';
  lang?: 'en' | 'kn';
  showTagline?: boolean;
  showKannada?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'header' | 'light';
}

export function BrandLogo({
  role = 'customer',
  lang = 'en',
  showTagline = false,
  showKannada = false,
  size = 'md',
  variant = 'header',
}: BrandLogoProps) {
  const brandName = getBrandName();
  const iconDim = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-11 w-11' : 'h-8 w-8 sm:h-9 sm:w-9';
  const knSize = size === 'sm' ? 'text-sm sm:text-base' : size === 'lg' ? 'text-xl sm:text-2xl' : 'text-sm sm:text-lg';
  const enSize = size === 'sm' ? 'text-xs sm:text-sm' : size === 'lg' ? 'text-base sm:text-lg' : 'text-xs sm:text-sm';
  const isLight = variant === 'light';

  const roleBadgeText =
    role === 'business'
      ? lang === 'kn'
        ? 'ವ್ಯಾಪಾರ'
        : 'Business'
      : role === 'partner'
        ? lang === 'kn'
          ? 'ಪಾಲುದಾರ'
          : 'Partner'
        : role === 'admin'
          ? lang === 'kn'
            ? 'ನಿರ್ವಹಣೆ'
            : 'Admin'
          : null;

  const badgeColors =
    role === 'business'
      ? 'bg-[#087F8C] text-white'
      : role === 'partner'
        ? 'bg-[#F97316] text-white'
        : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200';

  return (
    <span className="inline-flex items-center gap-2 sm:gap-2.5 min-w-0 max-w-full overflow-hidden">
      <span
        className={`${iconDim} shrink-0 rounded-xl bg-[#FFF8ED] p-0.5 flex items-center justify-center shadow-sm border border-amber-200/60 overflow-hidden`}
      >
        <img
          src={BRAND_ASSETS.icon}
          alt={brandName}
          className="h-full w-full object-contain"
        />
      </span>
      <span className="flex flex-col leading-tight min-w-0 flex-1 overflow-hidden">
        <span className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span
            className={`${knSize} font-extrabold tracking-tight truncate ${
              isLight ? 'text-[#14532D]' : 'text-white'
            }`}
          >
            {BRAND_IDENTITY.displayNameKn}
          </span>
          <span
            className={`${enSize} font-bold tracking-tight truncate ${
              isLight ? 'text-[#087F8C]' : 'text-amber-200'
            }`}
          >
            {brandName}
          </span>
          {roleBadgeText && (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeColors}`}
            >
              {roleBadgeText}
            </span>
          )}
        </span>
        {showTagline && (
          <span
            className={`text-[10px] font-medium truncate max-w-[165px] sm:max-w-none ${
              isLight ? 'text-[#4B5E52]' : 'text-emerald-100/90'
            }`}
          >
            {lang === 'kn' ? BRAND_IDENTITY.taglineKn : BRAND_IDENTITY.taglineEn}
          </span>
        )}
      </span>
    </span>
  );
}
