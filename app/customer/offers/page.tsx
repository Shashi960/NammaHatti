'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Store, Clock, ArrowRight } from 'lucide-react';

export default function CustomerOffersPage() {
  const [offers, setOffers] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'favorites' | 'expiring'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (filter === 'favorites') qs.set('favorites', 'true');
        if (filter === 'expiring') qs.set('expiringSoon', 'true');
        const res = await fetch(`/api/offers?${qs.toString()}`, { cache: 'no-store' });
        const d = await res.json();
        if (res.ok) setOffers(d.offers || []);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [filter]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5" data-testid="customer-offers-page">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Local Shop Offers</h1>
        <p className="text-xs text-slate-500">
          Active discounts and announcements from verified NammaPete shops.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'all', label: 'All Active Offers' },
            { key: 'favorites', label: 'Favorite Shops' },
            { key: 'expiring', label: 'Expiring Soon' },
          ] as const
        ).map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${
              filter === f.key
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading active offers...</p>
      ) : offers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          No active offers match this filter right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {offers.map((o) => (
            <div key={o.offerId} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#14532D] flex items-center gap-1">
                    <Store className="h-3.5 w-3.5" /> {o.shopName}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-orange-50 text-[#F97316] font-extrabold text-[10px]">
                    {o.offerType.endsWith('_PERCENT')
                      ? `${o.discountPercent}% OFF`
                      : o.offerType === 'ANNOUNCEMENT'
                      ? 'ANNOUNCEMENT'
                      : `₹${Math.round((o.discountFixedPaise || 0) / 100)} OFF`}
                  </span>
                </div>
                <h2 className="text-sm font-extrabold text-slate-900">{o.title}</h2>
                {o.titleKn && <p className="text-xs font-semibold text-[#14532D]">{o.titleKn}</p>}
                {o.description && <p className="text-xs text-slate-600">{o.description}</p>}
                {o.minPurchasePaise > 0 && (
                  <p className="text-[11px] text-slate-500">
                    Min purchase: ₹{Math.round(o.minPurchasePaise / 100)}
                  </p>
                )}
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Ends {new Date(o.expiresAt).toLocaleDateString()}
                </span>
                <Link
                  href={`/shops/${o.shopId}`}
                  className="font-bold text-[#087F8C] hover:underline flex items-center gap-1"
                >
                  Shop Now <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
