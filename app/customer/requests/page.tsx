'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, ShoppingBag, Loader2, XCircle, Flag, Clock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useLocation } from '@/context/LocationContext';
import { INITIAL_CATEGORIES } from '@/lib/categories';

export default function CustomerProductRequestsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { addItem } = useCart();
  const { currentLocation } = useLocation();

  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState(INITIAL_CATEGORIES[0]?.name || 'Grocery & Essentials');
  const [requiredQuantity, setRequiredQuantity] = useState(1);
  const [unit, setUnit] = useState('unit');
  const [brand, setBrand] = useState('');
  const [referenceImageUrl, setReferenceImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [approximateLocality, setApproximateLocality] = useState('');

  useEffect(() => {
    if (!approximateLocality && currentLocation?.city) {
      setApproximateLocality(currentLocation.city);
    }
  }, [currentLocation?.city, approximateLocality]);

  const loadRequests = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/product-requests');
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.requests)) {
        setRequests(data.requests);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadRequests();
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setSubmitting(true);
    try {
      const hasCoords =
        typeof currentLocation?.latitude === 'number' &&
        typeof currentLocation?.longitude === 'number' &&
        Math.abs(currentLocation.latitude) > 0.001;
      const res = await fetch('/api/product-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName,
          category,
          requiredQuantity,
          unit,
          brand,
          referenceImageUrl,
          description,
          approximateLocality,
          ...(hasCoords
            ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude }
            : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error || 'Could not submit product request.');
      } else {
        setMsg(`Request posted! ${json.notifiedShopsCount || 0} eligible verified shop(s) notified.`);
        setProductName('');
        setBrand('');
        setReferenceImageUrl('');
        setDescription('');
        await loadRequests();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectOffer = async (requestId: string, offerId: string) => {
    setErr('');
    setMsg('');
    const res = await fetch(`/api/product-requests/${requestId}/offers/${offerId}/select`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(json.error || 'Could not select offer.');
      return;
    }
    if (json.cartItem) {
      const ci = json.cartItem;
      addItem(
        {
          productId: ci.productId,
          shopId: ci.shopId,
          shopName: ci.shopName,
          name: ci.name,
          price: ci.price,
          unit: ci.unit,
          weightKg: ci.weightKg,
          imageUrl: ci.imageUrl,
        },
        ci.quantity
      );
      router.push('/cart');
    }
  };

  const handleCancel = async (requestId: string) => {
    setErr('');
    const res = await fetch(`/api/product-requests/${requestId}`, { method: 'DELETE' });
    if (res.ok) {
      setMsg('Product request cancelled.');
      await loadRequests();
    }
  };

  const handleReport = async (requestId: string) => {
    const reason = window.prompt('Describe the issue with this request or offer (min 10 chars):');
    if (!reason || reason.trim().length < 10) return;
    const res = await fetch(`/api/product-requests/${requestId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    if (res.ok) setMsg('Report submitted for admin review.');
  };

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Request an Unavailable Product</h1>
          <p className="text-xs text-slate-500 mt-1">
            Ask verified nearby shops for items not yet listed. Accepting an offer adds it to your cart for standard checkout—no auto-payment.
          </p>
        </div>
        <Link href="/customer/search" className="text-xs font-bold text-[#0f766e] hover:underline">
          Browse Catalog →
        </Link>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {err}
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4 text-xs">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Plus className="h-4 w-4 text-[#0f766e]" />
          <span>Post New Product Request</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Product Name *</label>
            <input type="text" required value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="e.g., Cold-Pressed Coconut Oil" className="w-full rounded-lg border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Category *</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2">
              {INITIAL_CATEGORIES.map((c) => (
                <option key={c.slug} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Required Quantity *</label>
            <div className="flex gap-2">
              <input type="number" min={1} max={1000} required value={requiredQuantity} onChange={(e) => setRequiredQuantity(Number(e.target.value))} className="w-1/2 rounded-lg border border-slate-300 p-2" />
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="unit / kg / pack" className="w-1/2 rounded-lg border border-slate-300 p-2" />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Approximate Locality * (no exact address)</label>
            <input type="text" required value={approximateLocality} onChange={(e) => setApproximateLocality(e.target.value)} placeholder="Your neighbourhood / town" className="w-full rounded-lg border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Brand (Optional)</label>
            <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Optional preferred brand" className="w-full rounded-lg border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reference Image URL (Optional)</label>
            <input type="url" value={referenceImageUrl} onChange={(e) => setReferenceImageUrl(e.target.value)} placeholder="https://..." className="w-full rounded-lg border border-slate-300 p-2" />
          </div>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Additional Details (Optional)</label>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Size, variant, or packing preference..." className="w-full rounded-lg border border-slate-300 p-2" />
        </div>

        <button type="submit" disabled={submitting} className="rounded-full bg-[#0f766e] px-6 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-50">
          {submitting ? 'Sending Request...' : 'Notify Verified Nearby Shops'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">Your Product Requests ({requests.length})</h2>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-[#0f766e]" /></div>
        ) : requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            No product requests submitted yet.
          </div>
        ) : (
          requests.map((reqDoc) => (
            <div key={reqDoc._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {reqDoc.productName}{' '}
                    <span className="font-normal text-slate-500">
                      ({reqDoc.requiredQuantity} {reqDoc.unit})
                    </span>
                  </h3>
                  <p className="text-slate-600 mt-0.5">
                    {reqDoc.category} {reqDoc.brand ? `· Brand: ${reqDoc.brand}` : ''} · Area: {reqDoc.customerLocality}
                  </p>
                  <p className="text-slate-400 mt-0.5 flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Expires {new Date(reqDoc.expiresAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${reqDoc.status === 'OPEN' ? 'bg-teal-100 text-teal-800' : reqDoc.status === 'OFFER_SELECTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                    {reqDoc.status}
                  </span>
                  {reqDoc.status === 'OPEN' && (
                    <button type="button" onClick={() => void handleCancel(reqDoc._id)} className="inline-flex items-center gap-1 text-rose-700 font-semibold hover:underline">
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                  <button type="button" onClick={() => void handleReport(reqDoc._id)} className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-700">
                    <Flag className="h-3.5 w-3.5" /> Report
                  </button>
                </div>
              </div>

              {(reqDoc.offers || []).length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-3 text-slate-500">
                  Waiting for verified shops to respond with price and availability.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {reqDoc.offers.map((off: any) => (
                    <div key={off.offerId} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{off.shopName}</span>
                        <span className="text-sm font-black text-[#0f766e]">₹{off.confirmedPriceRupees.toFixed(2)}</span>
                      </div>
                      <p className="text-slate-600">
                        {off.availability} · Qty: {off.availableQuantity} · Prep: ~{off.prepTimeMinutes} min
                      </p>
                      {off.note && <p className="text-slate-500 italic">&ldquo;{off.note}&rdquo;</p>}
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-slate-400">
                          Offer valid until {new Date(off.expiresAt).toLocaleString()}
                        </span>
                        {off.status === 'ACTIVE' && reqDoc.status === 'OPEN' ? (
                          <button
                            type="button"
                            onClick={() => void handleSelectOffer(reqDoc._id, off.offerId)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3 py-1 font-bold text-white hover:bg-teal-800"
                          >
                            <ShoppingBag className="h-3 w-3" /> Add Offer to Cart
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> {off.status}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
