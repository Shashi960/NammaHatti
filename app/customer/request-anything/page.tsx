'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { DynamicAttributeFields } from '@/components/catalog/DynamicAttributeFields';
import { OrderContactButton } from '@/components/calling/OrderContactButton';
import { Plus, Trash2, Upload, Send, Save, Store, CheckCircle2, Sparkles, Search } from 'lucide-react';

interface ListItemDraft {
  productId?: string;
  masterProductId?: string;
  productName: string;
  categoryId: string;
  quantity: number;
  unit: string;
  brand: string;
  specifications: string;
  preferredShopId: string;
  attributes: Record<string, any>;
  referenceImageUrls: string[];
  allowAlternative: boolean;
}

const emptyItem = (): ListItemDraft => ({
  productName: '',
  categoryId: 'groceries',
  quantity: 1,
  unit: 'piece',
  brand: '',
  specifications: '',
  preferredShopId: '',
  attributes: {},
  referenceImageUrls: [],
  allowAlternative: true,
});

export default function RequestAnythingPage() {
  const [items, setItems] = useState<ListItemDraft[]>([emptyItem()]);
  const [categories, setCategories] = useState<any[]>([]);
  const [shops, setShops] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [maxTotalBudgetRupees, setMaxTotalBudgetRupees] = useState('');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogResults, setCatalogResults] = useState<any[]>([]);
  const [selectedQuoteItems, setSelectedQuoteItems] = useState<Record<string, Record<string, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Suggest a shop state
  const [suggestShopName, setSuggestShopName] = useState('');
  const [suggestCategory, setSuggestCategory] = useState('groceries');
  const [suggestLocality, setSuggestLocality] = useState('');
  const [suggestReason, setSuggestReason] = useState('');

  const loadData = useCallback(async () => {
    const [cRes, rRes, sRes] = await Promise.all([
      fetch('/api/categories'),
      fetch('/api/assisted-shopping/requests', { cache: 'no-store' }),
      fetch('/api/shops?limit=50'),
    ]);
    if (cRes.ok) setCategories((await cRes.json()).categories || []);
    if (sRes.ok) setShops((await sRes.json()).shops || []);
    if (rRes.ok) {
      const rd = await rRes.json();
      const list = rd.requests || [];
      setRequests(list);
      const initSel: Record<string, Record<string, boolean>> = {};
      for (const r of list) {
        initSel[r._id] = {};
        for (const it of r.items || []) {
          initSel[r._id][it.itemId] = it.status === 'AVAILABLE' || it.status === 'ALTERNATIVE_PROPOSED';
        }
      }
      setSelectedQuoteItems(initSel);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCatalogSearch = async () => {
    if (!catalogQuery.trim()) {
      setCatalogResults([]);
      return;
    }
    const res = await fetch(`/api/products?q=${encodeURIComponent(catalogQuery.trim())}&limit=8`);
    if (res.ok) {
      const d = await res.json();
      setCatalogResults(d.products || []);
    }
  };

  const addListedProduct = (prod: any) => {
    setItems((prev) => [
      ...prev.filter((i) => i.productName.trim() || i.referenceImageUrls.length > 0),
      {
        productId: prod._id,
        masterProductId: prod.masterProductId || undefined,
        productName: prod.nameEn || prod.name,
        categoryId: prod.category || 'groceries',
        quantity: 1,
        unit: prod.unit || 'piece',
        brand: prod.brand || '',
        specifications: '',
        preferredShopId: prod.shopId || '',
        attributes: prod.attributes || {},
        referenceImageUrls: [],
        allowAlternative: true,
      },
    ]);
    setCatalogResults([]);
    setCatalogQuery('');
  };

  const handleImageUpload = async (idx: number, file: File) => {
    setErr('');
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/assisted-shopping/uploads', { method: 'POST', body: fd });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Image upload failed');
      return;
    }
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx ? { ...it, referenceImageUrls: [...it.referenceImageUrls, d.imageUrl].slice(0, 3) } : it
      )
    );
  };

  const handleSubmit = async (submit: boolean) => {
    setSubmitting(true);
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/assisted-shopping/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submit,
          maxTotalBudgetPaise: maxTotalBudgetRupees ? Math.round(Number(maxTotalBudgetRupees) * 100) : undefined,
          items,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'Failed to save shopping request');
        return;
      }
      setMsg(submit ? `Submitted request ${d.request.requestCode} for sourcing` : `Saved draft ${d.request.requestCode}`);
      setItems([emptyItem()]);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDraft = async (reqId: string) => {
    setErr('');
    const res = await fetch(`/api/assisted-shopping/requests/${reqId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SUBMIT_DRAFT' }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Failed to submit draft');
      return;
    }
    setMsg(`Draft ${d.request?.requestCode || ''} submitted for sourcing.`);
    await loadData();
  };

  const handleApproveQuote = async (reqDoc: any, partial = false) => {
    setErr('');
    const selMap = selectedQuoteItems[reqDoc._id] || {};
    const approvedItemIds = partial
      ? Object.entries(selMap)
          .filter(([, v]) => v)
          .map(([k]) => k)
      : undefined;

    const res = await fetch(`/api/assisted-shopping/requests/${reqDoc._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'APPROVE_QUOTATION',
        approvedQuotationVersion: reqDoc.quotationVersion,
        ...(approvedItemIds ? { approvedItemIds } : {}),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Quotation approval failed');
      return;
    }
    setMsg(`Approved quotation v${reqDoc.quotationVersion}! Partner task ${d.task?.taskId || ''} created.`);
    await loadData();
  };

  const handleSuggestShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const res = await fetch('/api/shop-suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: suggestShopName,
        category: suggestCategory,
        locality: suggestLocality,
        reason: suggestReason,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Shop suggestion failed');
      return;
    }
    setMsg(`Shop suggestion recorded (${d.suggestionId}, demand count: ${d.demandCount})`);
    setSuggestShopName('');
    setSuggestLocality('');
    setSuggestReason('');
  };

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 space-y-6" data-testid="request-anything-page">
      <div className="rounded-2xl border border-[#A3B8A5] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-[#14532D] font-extrabold text-xl">
          <Sparkles className="h-5 w-5 text-[#F97316]" />
          <span>Request Anything (ಬೇಕಾದ ವಸ್ತುಗಳನ್ನು ಕೇಳಿ)</span>
        </div>
        <p className="text-xs text-slate-600 mt-1">
          Combine listed catalog products and custom missing items across any category or shop, upload reference photos, and confirm an itemized quotation before paying.
        </p>
      </div>

      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">{err}</div>}
      {msg && <div className="rounded-xl border border-[#A3B8A5] bg-emerald-50 p-3 text-xs font-semibold text-[#14532D]">{msg}</div>}

      {/* Add Listed Catalog Product for Mixed Lists */}
      <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2 text-xs shadow-sm">
        <div className="font-bold text-slate-800">Optional: Add Existing Catalog Product (Mixed Request)</div>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Search listed products to include in this request..."
            value={catalogQuery}
            onChange={(e) => setCatalogQuery(e.target.value)}
            className="flex-1 rounded-lg border border-[#A3B8A5] px-3 py-2"
          />
          <button
            type="button"
            onClick={() => void handleCatalogSearch()}
            className="inline-flex items-center gap-1 rounded-full border border-[#A3B8A5] bg-emerald-50 px-4 py-2 font-bold text-[#14532D]"
          >
            <Search className="h-3.5 w-3.5" /> Search
          </button>
        </div>
        {catalogResults.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {catalogResults.map((p) => (
              <button
                key={p._id}
                type="button"
                onClick={() => addListedProduct(p)}
                className="rounded-full border border-[#A3B8A5] bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-800 hover:bg-emerald-50"
              >
                + {p.nameEn || p.name} (₹{p.price})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Shopping List Builder */}
      <div className="space-y-4">
        {items.map((item, idx) => (
          <div key={idx} className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-3 text-xs shadow-sm">
            <div className="flex items-center justify-between">
              <strong className="text-sm text-slate-900">
                Item #{idx + 1} {item.productId ? '(Catalog Listed)' : '(Custom / Unlisted)'}
              </strong>
              {items.length > 1 && (
                <button type="button" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="text-rose-600 hover:text-rose-800 flex items-center gap-1">
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                placeholder="Product name (or leave blank if uploading photo)"
                value={item.productName}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, productName: e.target.value } : x)))}
                className="sm:col-span-2 rounded-lg border border-[#A3B8A5] px-3 py-2"
              />
              <select
                value={item.categoryId}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, categoryId: e.target.value, attributes: {} } : x)))}
                className="rounded-lg border border-[#A3B8A5] px-3 py-2 bg-white"
              >
                {categories.length > 0 ? (
                  categories.map((c) => <option key={c.slug} value={c.slug}>{c.nameEn || c.name}</option>)
                ) : (
                  <>
                    <option value="groceries">Grocery &amp; Provisions</option>
                    <option value="electrical">Electrical</option>
                    <option value="clothing">Clothing</option>
                    <option value="automobile">Automobile Spare Parts</option>
                  </>
                )}
              </select>
              <input
                type="number"
                min={1}
                placeholder="Qty"
                value={item.quantity}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) || 1 } : x)))}
                className="rounded-lg border border-[#A3B8A5] px-3 py-2"
              />
              <input
                type="text"
                placeholder="Unit (piece, kg, box)"
                value={item.unit}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))}
                className="rounded-lg border border-[#A3B8A5] px-3 py-2"
              />
              <input
                type="text"
                placeholder="Brand (optional)"
                value={item.brand}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, brand: e.target.value } : x)))}
                className="rounded-lg border border-[#A3B8A5] px-3 py-2"
              />
              <input
                type="text"
                placeholder="Specifications / model / size notes"
                value={item.specifications}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, specifications: e.target.value } : x)))}
                className="sm:col-span-2 rounded-lg border border-[#A3B8A5] px-3 py-2"
              />
              <select
                value={item.preferredShopId}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, preferredShopId: e.target.value } : x)))}
                className="rounded-lg border border-[#A3B8A5] px-3 py-2 bg-white"
              >
                <option value="">Any Nearby Shop (Optional)</option>
                {shops.map((sh) => (
                  <option key={sh._id} value={sh._id}>{sh.businessName}</option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={item.allowAlternative}
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, allowAlternative: e.target.checked } : x)))}
              />
              <span>Allow admin to propose an alternative product if unavailable</span>
            </label>

            <DynamicAttributeFields
              categorySlug={item.categoryId}
              values={item.attributes}
              onChange={(nextAttrs) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, attributes: nextAttrs } : x)))}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#A3B8A5] bg-emerald-50 px-3 py-1.5 font-bold text-[#14532D]">
                <Upload className="h-3.5 w-3.5" />
                <span>Camera / Gallery Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageUpload(idx, f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              {item.referenceImageUrls.length > 0 && (
                <div className="flex gap-2">
                  {item.referenceImageUrls.map((u, ui) => (
                    <img key={ui} src={u} alt="Reference" className="h-12 w-12 rounded-lg object-cover border border-[#A3B8A5]" />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#A3B8A5] bg-white p-4 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setItems((p) => [...p, emptyItem()])}
              className="inline-flex items-center gap-1 rounded-full border border-[#A3B8A5] px-3.5 py-2 font-bold text-[#14532D] hover:bg-emerald-50"
            >
              <Plus className="h-4 w-4" /> Add Another Item
            </button>
            <input
              type="number"
              min={0}
              placeholder="Max Budget ₹ (optional)"
              value={maxTotalBudgetRupees}
              onChange={(e) => setMaxTotalBudgetRupees(e.target.value)}
              className="w-40 rounded-lg border border-[#A3B8A5] px-3 py-2"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit(false)}
              className="inline-flex items-center gap-1 rounded-full border border-[#A3B8A5] px-4 py-2 font-bold text-slate-700"
            >
              <Save className="h-3.5 w-3.5" /> Save Draft
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#14532D] px-5 py-2 font-bold text-white hover:bg-emerald-900"
            >
              <Send className="h-3.5 w-3.5" /> Submit Price &amp; Availability Request
            </button>
          </div>
        </div>
      </div>

      {/* My Requests & Quotations */}
      <div className="rounded-2xl border border-[#A3B8A5] bg-white p-5 space-y-3 text-xs">
        <h2 className="text-sm font-extrabold text-slate-900">My Assisted Shopping Requests ({requests.length})</h2>
        {requests.map((r) => (
          <div key={r._id} className="rounded-xl border border-[#D1DDD3] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-slate-900">{r.requestCode} · {r.requestType} · {r.status}</strong>
              {r.status === 'QUOTED' && (
                <span className="font-bold text-[#14532D]">
                  Quote v{r.quotationVersion}: ₹{Math.round((r.quotedGrandTotalPaise || 0) / 100)}
                </span>
              )}
            </div>
            <div className="space-y-1">
              {(r.items || []).map((it: any) => {
                const selectable = r.status === 'QUOTED' && (it.status === 'AVAILABLE' || it.status === 'ALTERNATIVE_PROPOSED');
                return (
                  <label key={it.itemId} className="flex items-center justify-between text-[11px] text-slate-600 gap-2">
                    <span className="flex items-center gap-1.5">
                      {selectable && (
                        <input
                          type="checkbox"
                          checked={Boolean(selectedQuoteItems[r._id]?.[it.itemId])}
                          onChange={(e) =>
                            setSelectedQuoteItems((prev) => ({
                              ...prev,
                              [r._id]: { ...(prev[r._id] || {}), [it.itemId]: e.target.checked },
                            }))
                          }
                        />
                      )}
                      <span>{it.productName} × {it.quantity} ({it.status})</span>
                    </span>
                    {it.confirmedTotalPaise > 0 && <span>₹{Math.round(it.confirmedTotalPaise / 100)}</span>}
                  </label>
                );
              })}
            </div>
            {r.status === 'DRAFT' && (
              <button
                type="button"
                onClick={() => void handleSubmitDraft(r._id)}
                className="rounded-full bg-[#14532D] px-4 py-1.5 font-bold text-white"
              >
                Submit Draft
              </button>
            )}
            {r.status === 'QUOTED' && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleApproveQuote(r, false)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#14532D] px-4 py-1.5 font-bold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve Full Quote
                </button>
                <button
                  type="button"
                  onClick={() => void handleApproveQuote(r, true)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#14532D] px-4 py-1.5 font-bold text-[#14532D]"
                >
                  Approve Selected Items
                </button>
              </div>
            )}
            {r.linkedTaskId && r.status === 'IN_FULFILLMENT' && (
              <div className="flex flex-wrap gap-2 pt-1">
                <OrderContactButton orderId={r.linkedTaskId} target="partner" labelEn="Call Delivery Partner" />
                <OrderContactButton orderId={r.linkedTaskId} target="support" labelEn="Contact Support" />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Suggest a Missing Shop */}
      <form onSubmit={handleSuggestShop} className="rounded-2xl border border-[#A3B8A5] bg-white p-5 space-y-3 text-xs">
        <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
          <Store className="h-4 w-4 text-[#F97316]" /> Suggest a Missing Local Shop (ಹೊಸ ಅಂಗಡಿ ಸೂಚಿಸಿ)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input required placeholder="Shop Name" value={suggestShopName} onChange={(e) => setSuggestShopName(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-2" />
          <input required placeholder="Category" value={suggestCategory} onChange={(e) => setSuggestCategory(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-2" />
          <input required placeholder="Locality / Town" value={suggestLocality} onChange={(e) => setSuggestLocality(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-2" />
          <input placeholder="Reason (optional)" value={suggestReason} onChange={(e) => setSuggestReason(e.target.value)} className="sm:col-span-3 rounded-lg border border-[#A3B8A5] px-3 py-2" />
        </div>
        <button type="submit" className="rounded-full bg-[#F97316] px-4 py-2 font-bold text-white">
          Submit Shop Suggestion
        </button>
      </form>
    </div>
  );
}
