'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AppLanguage, translate } from '@/lib/i18n/dictionary';

interface LanguageContextType {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: async () => undefined,
  t: (key, fallback) => translate('en', key, fallback),
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>('en');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('wb_lang');
      if (saved === 'kn' || saved === 'en') {
        setLanguageState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  const setLanguage = useCallback(async (next: AppLanguage) => {
    setLanguageState(next);
    try {
      window.localStorage.setItem('wb_lang', next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
    try {
      await fetch('/api/auth/language', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: next }),
      });
    } catch {
      // Ignore if unauthenticated guest switches language locally
    }
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) => translate(language, key, fallback),
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
