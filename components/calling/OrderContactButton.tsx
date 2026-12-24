'use client';

import React, { useState } from 'react';
import { Phone, Copy, Check } from 'lucide-react';

interface OrderContactButtonProps {
  orderId: string;
  target: 'partner' | 'customer' | 'shop' | 'support';
  stopId?: string;
  labelEn: string;
  labelKn?: string;
}

export function OrderContactButton({ orderId, target, stopId, labelEn, labelKn }: OrderContactButtonProps) {
  const [contact, setContact] = useState<{ phone: string; telUrl: string; privacyNotice?: string } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleFetchContact = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ target });
      if (stopId) qs.set('stopId', stopId);
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/contact?${qs.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Calling unavailable');
        return;
      }
      setContact({ phone: data.phone, telUrl: data.telUrl, privacyNotice: data.privacyNotice });
    } catch {
      setError('Unable to load contact');
    } finally {
      setLoading(false);
    }
  };

  if (contact) {
    return (
      <div className="inline-flex flex-col gap-1 rounded-xl border border-[#A3B8A5] bg-emerald-50 px-3 py-1.5 text-xs">
        <div className="inline-flex flex-wrap items-center gap-2">
          <a
            href={contact.telUrl}
            className="inline-flex items-center gap-1.5 font-bold text-[#14532D] hover:underline"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>Call {contact.phone}</span>
          </a>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(contact.phone).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 rounded border border-[#A3B8A5] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        {contact.privacyNotice && <span className="text-[10px] text-slate-600">{contact.privacyNotice}</span>}
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={() => void handleFetchContact()}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#A3B8A5] bg-white px-3 py-1.5 text-xs font-bold text-[#14532D] hover:bg-emerald-50 disabled:opacity-50"
      >
        <Phone className="h-3.5 w-3.5" />
        <span>
          {loading ? 'Checking...' : labelEn}
          {labelKn ? ` (${labelKn})` : ''}
        </span>
      </button>
      {error && <span className="text-[11px] text-rose-600">{error}</span>}
    </div>
  );
}
