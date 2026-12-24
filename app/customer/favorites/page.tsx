'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Store, HeartOff, ArrowRight } from 'lucide-react';

export default function CustomerFavoritesPage() {
  const [favorites, setFavorites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/customer/favorites', { cache: 'no-store' });
      const d = await res.json();
      if (res.ok) setFavorites(d.favorites || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const unfollow = async (shopId: string) => {
    await fetch(`/api/customer/favorites?shopId=${encodeURIComponent(shopId)}`, {
      method: 'DELETE',
    });
    await load();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4" data-testid="customer-favorites-page">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Favorite Shops</h1>
        <p className="text-xs text-slate-500">Quick access to local shops you follow.</p>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading favorite shops...</p>
      ) : favorites.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <Store className="h-8 w-8 text-slate-300 mx-auto" />
          <p className="text-xs text-slate-600">You have not followed any shops yet.</p>
          <Link href="/shops" className="inline-block text-xs font-bold text-[#14532D] underline">
            Browse nearby verified shops →
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {favorites.map((f) => (
            <div key={f.shopId} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">{f.shop?.businessName}</h2>
                <p className="text-xs text-slate-500">{f.shop?.category} · {f.shop?.location?.city}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void unfollow(f.shopId)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1"
                >
                  <HeartOff className="h-3.5 w-3.5" /> Unfollow
                </button>
                <Link
                  href={`/shops/${f.shopId}`}
                  className="px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold flex items-center gap-1"
                >
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
