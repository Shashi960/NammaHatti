'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Download, CheckCircle2, AlertTriangle, Archive, Search } from 'lucide-react';
import { DynamicAttributeFields } from '@/components/catalog/DynamicAttributeFields';

export default function AdminMasterCatalogPage() {
  const [items, setItems] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [counts, setCounts] = useState({ verified: 0, pendingReview: 0, draft: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [nameEn, setNameEn] = useState('');
  const [nameKn, setNameKn] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState('grocery');
  const [packageSize, setPackageSize] = useState('1 kg');
  const [unit, setUnit] = useState('kg');
  const [variant, setVariant] = useState('');
  const [barcode, setBarcode] = useState('');
  const [aliases, setAliases] = useState('');
  const [attributes, setAttributes] = useState<Record<string, any>>({});
  const [categoriesList, setCategoriesList] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'all') qs.set('verificationStatus', statusFilter);
      const [res, subRes, catRes] = await Promise.all([
        fetch(`/api/admin/master-catalog?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/admin/catalog/submissions?status=PENDING_REVIEW', { cache: 'no-store' }),
        fetch('/api/categories', { cache: 'no-store' }),
      ]);
      if (catRes.ok) {
        const cd = await catRes.json();
        setCategoriesList(cd.categories || []);
      }
      const d = await res.json();
      if (res.ok) {
        setItems(d.items || []);
        setCounts(d.counts || { verified: 0, pendingReview: 0, draft: 0 });
      }
      if (subRes.ok) {
        const sd = await subRes.json();
        setSubmissions(sd.submissions || []);
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch('/api/admin/master-catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameEn,
        nameKn,
        brand,
        categoryId,
        categoryName: categoryId,
        packageSize,
        unit,
        variant,
        barcode,
        searchAliases: aliases.split(',').map((s) => s.trim()).filter(Boolean),
        attributes,
        verificationStatus: 'VERIFIED',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: d.error || 'Failed to create master product' });
      return;
    }
    setMsg({ type: 'ok', text: `Created ${d.item.masterProductId}: ${d.item.nameEn}` });
    setNameEn('');
    setNameKn('');
    setVariant('');
    setBarcode('');
    setAliases('');
    setAttributes({});
    await load();
  };

  const updateStatus = async (masterProductId: string, verificationStatus: string) => {
    await fetch('/api/admin/master-catalog', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterProductId, verificationStatus }),
    });
    await load();
  };

  return (
    <div className="space-y-6" data-testid="admin-master-catalog-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Master Product Catalog</h1>
          <p className="text-xs text-slate-500">
            Verified: {counts.verified} · Pending Review: {counts.pendingReview} · Draft: {counts.draft}
          </p>
        </div>
        <div className="flex gap-2">
          <a
            href="/api/admin/master-catalog/import"
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5" /> CSV Template
          </a>
          <a
            href="/api/admin/master-catalog/import?export=true"
            className="px-3 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
      </div>

      {msg && (
        <div className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 border ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          {msg.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          <span>{msg.text}</span>
        </div>
      )}

      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
          <Plus className="h-4 w-4 text-[#F97316]" /> Add Verified Master Product
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <input required value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="English Name (e.g. Tata Salt)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={nameKn} onChange={(e) => setNameKn(e.target.value)} placeholder="Kannada Name (e.g. ಟಾಟಾ ಉಪ್ಪು)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Brand (optional)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setAttributes({}); }} className="rounded-lg border border-slate-200 px-3 py-2 bg-white">
            {categoriesList.length > 0 ? (
              categoriesList.map((c: any) => (
                <option key={c.slug} value={c.slug}>
                  {c.parentSlug ? `↳ ${c.nameEn || c.name}` : c.nameEn || c.name}
                </option>
              ))
            ) : (
              <>
                <option value="groceries">Grocery &amp; Provisions</option>
                <option value="clothing">Clothing</option>
                <option value="electrical">Electrical</option>
                <option value="automobile">Automobile Spare Parts</option>
              </>
            )}
          </select>
          <input value={packageSize} onChange={(e) => setPackageSize(e.target.value)} placeholder="Package Size (e.g. 1 kg)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <select value={unit} onChange={(e) => setUnit(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 bg-white">
            <option value="kg">kg</option>
            <option value="g">g</option>
            <option value="litre">litre</option>
            <option value="ml">ml</option>
            <option value="piece">piece</option>
            <option value="packet">packet</option>
            <option value="bottle">bottle</option>
            <option value="box">box</option>
            <option value="dozen">dozen</option>
            <option value="bunch">bunch</option>
          </select>
          <input value={variant} onChange={(e) => setVariant(e.target.value)} placeholder="Variant (e.g. Lite / Iodized)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Barcode (optional)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="Search Aliases (uppu, salt)" className="rounded-lg border border-slate-200 px-3 py-2" />
        </div>
        <DynamicAttributeFields categorySlug={categoryId} values={attributes} onChange={setAttributes} />
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-bold">
          Add to Master Catalog
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search English, Kannada, transliteration, barcode..." className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white">
            <option value="all">All Statuses</option>
            <option value="VERIFIED">Verified</option>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="DRAFT">Draft</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Loading master catalog...</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((m) => (
              <div key={m.masterProductId} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono text-[10px] text-slate-500 mr-2">{m.masterProductId}</span>
                  <strong className="text-slate-900">{m.nameEn}</strong>
                  {m.nameKn && <span className="ml-2 text-[#14532D] font-semibold">({m.nameKn})</span>}
                  {m.packageSize && <span className="ml-2 text-slate-600">{m.packageSize}</span>}
                  {m.variant && <span className="ml-1 text-slate-500">· {m.variant}</span>}
                  <p className="text-slate-500 mt-0.5">
                    {m.categoryId} · {m.verificationStatus} · Sold by <strong>{m.shopCount || 0}</strong> shop(s)
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {m.verificationStatus !== 'VERIFIED' && (
                    <button type="button" onClick={() => void updateStatus(m.masterProductId, 'VERIFIED')} className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white font-bold">
                      Verify
                    </button>
                  )}
                  {m.verificationStatus !== 'ARCHIVED' && (
                    <button type="button" onClick={() => void updateStatus(m.masterProductId, 'ARCHIVED')} className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold flex items-center gap-1">
                      <Archive className="h-3 w-3" /> Archive
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#A3B8A5] p-4 space-y-3" data-testid="admin-submissions-queue">
        <h2 className="text-sm font-extrabold text-slate-900">
          Shop Custom Product Submissions ({submissions.length} pending)
        </h2>
        {submissions.length === 0 ? (
          <p className="text-xs text-slate-500">No pending shop custom product submissions.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {submissions.map((sub) => (
              <div key={sub._id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <strong className="text-slate-900">{sub.name}</strong>
                  <span className="ml-2 text-slate-500">{sub.categoryName} · ₹{sub.price} / {sub.unit}</span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/admin/catalog/submissions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ productId: sub._id, action: 'promote' }),
                      });
                      await load();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white font-bold"
                  >
                    Promote to Master
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/admin/catalog/submissions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ productId: sub._id, action: 'reject', note: 'Needs clearer details' }),
                      });
                      await load();
                    }}
                    className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
