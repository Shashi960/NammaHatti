'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Plus, Pause, Play, Copy, XCircle, CheckCircle2, AlertTriangle } from 'lucide-react';

export default function BusinessOffersPage() {
  const { selectedStore } = useBusinessStore();
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [titleKn, setTitleKn] = useState('');
  const [description, setDescription] = useState('');
  const [offerType, setOfferType] = useState<string>('SHOP_PERCENT');
  const [discountPercent, setDiscountPercent] = useState('10');
  const [discountFixedRupees, setDiscountFixedRupees] = useState('20');
  const [minPurchaseRupees, setMinPurchaseRupees] = useState('0');
  const [maxDiscountRupees, setMaxDiscountRupees] = useState('0');
  const [maxTotalRedemptions, setMaxTotalRedemptions] = useState('0');
  const [maxPerCustomer, setMaxPerCustomer] = useState('0');
  const [audience, setAudience] = useState<'ALL_AREA' | 'FOLLOWERS' | 'CATEGORY_INTEREST'>('ALL_AREA');
  const [daysValid, setDaysValid] = useState('7');

  const loadOffers = useCallback(async () => {
    if (!selectedStore?._id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/business/offers?storeId=${selectedStore._id}`, { cache: 'no-store' });
      const d = await res.json();
      if (res.ok) setOffers(d.offers || []);
    } finally {
      setLoading(false);
    }
  }, [selectedStore?._id]);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  const handleCreate = async (action: 'DRAFT' | 'PUBLISH') => {
    if (!selectedStore?._id) return;
    setMsg(null);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + Math.max(1, Number(daysValid)) * 24 * 3600 * 1000);
    const res = await fetch('/api/business/offers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: selectedStore._id,
        title,
        titleKn,
        description,
        offerType,
        discountPercent: Number(discountPercent) || 0,
        discountFixedPaise: Math.round((Number(discountFixedRupees) || 0) * 100),
        minPurchasePaise: Math.round((Number(minPurchaseRupees) || 0) * 100),
        maxDiscountPaise: Math.round((Number(maxDiscountRupees) || 0) * 100),
        maxTotalRedemptions: Number(maxTotalRedemptions) || 0,
        maxRedemptionsPerCustomer: Number(maxPerCustomer) || 0,
        audience,
        startsAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        action,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: d.error || 'Could not create offer' });
      return;
    }
    setMsg({ type: 'ok', text: `Offer "${d.offer.title}" saved as ${d.offer.status}.` });
    setTitle('');
    setTitleKn('');
    setDescription('');
    await loadOffers();
  };

  const handleOfferAction = async (offerId: string, action: string) => {
    if (!selectedStore?._id) return;
    const res = await fetch(`/api/business/offers/${offerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId: selectedStore._id, action }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: d.error || 'Action failed' });
    } else {
      await loadOffers();
    }
  };

  return (
    <div className="space-y-6" data-testid="business-offers-page">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Shop Offers &amp; Discounts</h1>
        <p className="text-xs text-slate-500">
          Create shop-funded offers and promotional announcements for {selectedStore?.businessName || 'your store'}.
        </p>
      </div>

      {msg && (
        <div className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 border ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          {msg.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
          <Plus className="h-4 w-4 text-[#F97316]" /> Create Customized Offer
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Offer Title (e.g. 10% off Grocery)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={titleKn} onChange={(e) => setTitleKn(e.target.value)} placeholder="Kannada Title (e.g. ದಿನಸಿ ಮೇಲೆ 10% ರಿಯಾಯಿತಿ)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <select value={offerType} onChange={(e) => setOfferType(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 bg-white">
            <option value="SHOP_PERCENT">Shop-wide Percentage Discount</option>
            <option value="SHOP_FIXED">Shop-wide Fixed Discount (₹)</option>
            <option value="MIN_PURCHASE_DISCOUNT">Minimum Purchase Discount (₹)</option>
            <option value="ANNOUNCEMENT">Promotional Announcement (No discount)</option>
          </select>
          <select value={audience} onChange={(e) => setAudience(e.target.value as any)} className="rounded-lg border border-slate-200 px-3 py-2 bg-white">
            <option value="ALL_AREA">All Customers in Service Area</option>
            <option value="FOLLOWERS">Favorite Shop Followers</option>
            <option value="CATEGORY_INTEREST">Category Interest</option>
          </select>
          {offerType.endsWith('_PERCENT') ? (
            <input type="number" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} placeholder="Discount %" className="rounded-lg border border-slate-200 px-3 py-2" />
          ) : offerType !== 'ANNOUNCEMENT' ? (
            <input type="number" value={discountFixedRupees} onChange={(e) => setDiscountFixedRupees(e.target.value)} placeholder="Fixed Discount (₹)" className="rounded-lg border border-slate-200 px-3 py-2" />
          ) : null}
          <input type="number" value={minPurchaseRupees} onChange={(e) => setMinPurchaseRupees(e.target.value)} placeholder="Min Purchase (₹)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input type="number" value={maxDiscountRupees} onChange={(e) => setMaxDiscountRupees(e.target.value)} placeholder="Max Discount Cap (₹, 0=none)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input type="number" value={maxTotalRedemptions} onChange={(e) => setMaxTotalRedemptions(e.target.value)} placeholder="Max Total Redemptions (0=unlimited)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input type="number" value={maxPerCustomer} onChange={(e) => setMaxPerCustomer(e.target.value)} placeholder="Max Per Customer (0=unlimited)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input type="number" value={daysValid} onChange={(e) => setDaysValid(e.target.value)} placeholder="Valid for (days)" className="rounded-lg border border-slate-200 px-3 py-2" />
        </div>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Offer description & terms..." rows={2} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void handleCreate('DRAFT')} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">
            Save Draft
          </button>
          <button type="button" onClick={() => void handleCreate('PUBLISH')} className="px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-bold">
            Publish Offer
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900">Your Offers ({offers.length})</h2>
        {loading ? (
          <p className="text-xs text-slate-500">Loading offers...</p>
        ) : offers.length === 0 ? (
          <p className="text-xs text-slate-500">No offers created yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {offers.map((o) => (
              <div key={o.offerId} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <strong className="text-slate-900">{o.title}</strong>
                  {o.titleKn && <span className="ml-2 text-[#14532D] font-semibold">({o.titleKn})</span>}
                  <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{o.status}</span>
                  <p className="text-slate-500 mt-0.5">
                    Used: {o.redemptionCount}{o.maxTotalRedemptions > 0 ? ` / ${o.maxTotalRedemptions}` : ''} · Expires: {new Date(o.expiresAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {o.status === 'ACTIVE' && (
                    <button type="button" onClick={() => void handleOfferAction(o.offerId, 'PAUSE')} className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold flex items-center gap-1">
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                  )}
                  {(o.status === 'PAUSED' || o.status === 'DRAFT') && (
                    <button type="button" onClick={() => void handleOfferAction(o.offerId, 'RESUME')} className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold flex items-center gap-1">
                      <Play className="h-3 w-3" /> Activate
                    </button>
                  )}
                  <button type="button" onClick={() => void handleOfferAction(o.offerId, 'DUPLICATE')} className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold flex items-center gap-1">
                    <Copy className="h-3 w-3" /> Duplicate
                  </button>
                  {o.status !== 'CANCELLED' && (
                    <button type="button" onClick={() => void handleOfferAction(o.offerId, 'CANCEL')} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold flex items-center gap-1">
                      <XCircle className="h-3 w-3" /> End
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
