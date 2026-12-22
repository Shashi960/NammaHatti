'use client';

import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2 py-1 text-[11px] font-bold text-white"
      role="group"
      aria-label="Language switcher"
      data-testid="language-switcher"
    >
      {!compact && <Globe className="h-3 w-3 opacity-80 shrink-0" />}
      <button
        type="button"
        onClick={() => void setLanguage('en')}
        aria-pressed={language === 'en'}
        className={`rounded-full px-1.5 py-0.5 transition ${
          language === 'en' ? 'bg-white text-slate-900' : 'text-white/80 hover:text-white'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => void setLanguage('kn')}
        aria-pressed={language === 'kn'}
        className={`rounded-full px-1.5 py-0.5 transition ${
          language === 'kn' ? 'bg-white text-slate-900' : 'text-white/80 hover:text-white'
        }`}
      >
        ಕನ್ನಡ
      </button>
    </div>
  );
}
