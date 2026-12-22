'use client';

import React, { useEffect, useState } from 'react';
import { WifiOff, Download, RefreshCw, X } from 'lucide-react';

export function PwaClient() {
  const [isOffline, setIsOffline] = useState(false);
  const [updateWaiting, setUpdateWaiting] = useState<ServiceWorker | null>(null);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [dismissInstall, setDismissInstall] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!window.navigator.onLine);

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          if (reg.waiting) setUpdateWaiting(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateWaiting(nw);
              }
            });
          });
        })
        .catch(() => {
          // Ignore SW registration failure on unsupported origins
        });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  };

  const handleUpdate = () => {
    if (updateWaiting) {
      updateWaiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }
  };

  return (
    <>
      {isOffline && (
        <div
          role="status"
          className="fixed top-0 inset-x-0 z-[100] bg-amber-600 text-white px-4 py-1.5 text-center text-xs font-bold flex items-center justify-center gap-2 shadow"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline: Internet is required for checkout, PIN verification, and live tracking.</span>
        </div>
      )}

      {updateWaiting && (
        <div className="fixed bottom-16 right-4 z-[90] rounded-xl bg-[#17251D] text-white px-4 py-2.5 text-xs shadow-xl flex items-center gap-3">
          <span>New NammaPete version ready.</span>
          <button
            type="button"
            onClick={handleUpdate}
            className="inline-flex items-center gap-1 rounded-full bg-[#F97316] px-3 py-1 font-bold text-white hover:bg-orange-600"
          >
            <RefreshCw className="h-3 w-3" /> Update
          </button>
        </div>
      )}

      {installPrompt && !dismissInstall && (
        <div className="fixed bottom-16 left-4 z-[90] max-w-xs rounded-xl border border-emerald-200 bg-white p-3 shadow-xl text-xs flex items-center gap-2.5">
          <Download className="h-4 w-4 text-[#14532D] shrink-0" />
          <div className="flex-1">
            <p className="font-bold text-[#17251D]">Install NammaPete</p>
            <p className="text-[11px] text-[#4B5E52]">Quick access on mobile home screen.</p>
          </div>
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="rounded-full bg-[#14532D] px-3 py-1 font-bold text-white"
          >
            Install
          </button>
          <button
            type="button"
            aria-label="Dismiss install banner"
            onClick={() => setDismissInstall(true)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
