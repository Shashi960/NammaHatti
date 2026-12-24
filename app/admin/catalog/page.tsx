'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Store, Plus, Save, CheckCircle2, AlertTriangle, Archive } from 'lucide-react';

export default function AdminCatalogPage() {
  const [shops, setShops] = useState<any[]>([]);
  const [selectedShopId, setSelectedShopId] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add product form
  const [newName, setNewName] = useState('');
  const [newNameKn, setNewNameKn] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newUnit, setNewUnit] = useState('kg');
  const [newVariant, setNewVariant] = useState('');
  const [newPrice, setNewPrice] = useState('100');
  const [newStock, setNewStock] = useState('10');
  const [newAliases, setNewAliases] = useState('');
  const [authRef, setAuthRef] = useState('');
  const [reason, setReason] = useState('Admin-assisted rural catalog onboarding');

  const loadCatalog = useCallback(async (shopId = selectedShopId, q = search) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (shopId) qs.set('shopId', shopId);
      if (q.trim()) qs.set('search', q.trim());
      const res = await fetch(`/api/admin/catalog?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setShops(data.shops || []);
        setProducts(data.products || []);
        if (!shopId && data.shops?.length > 0) {
          setSelectedShopId(data.shops[0]._id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedShopId, search]);

  useEffect(() => {
    void loadCatalog();
  }, [selectedShopId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch('/api/admin/catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopId: selectedShopId,
        name: newName,
        nameKn: newNameKn,
        brand: newBrand,
        unit: newUnit,
        variant: newVariant,
        price: Number(newPrice),
        stock: Number(newStock),
        searchAliases: newAliases.split(',').map((s) => s.trim()).filter(Boolean),
        reason,
        shopAuthorizationRef: authRef,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: d.error || 'Failed to add product' });
      return;
    }
    setMsg({ type: 'ok', text: `Added "${d.product.name}" with audit log & shop notification.` });
    setNewName('');
    setNewNameKn('');
    setNewAliases('');
    await loadCatalog(selectedShopId);
  };

  const handleQuickKannadaSave = async (prod: any, nextNameKn: string) => {
    setMsg(null);
    const res = await fetch('/api/admin/catalog', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: prod._id,
        nameKn: nextNameKn,
        reason: 'Admin-assisted Kannada catalog translation',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: d.error || 'Update failed' });
    } else {
      setMsg({ type: 'ok', text: `Updated Kannada name for "${prod.name}".` });
      await loadCatalog(selectedShopId);
    }
  };

  const handleArchive = async (prod: any) => {
    const res = await fetch('/api/admin/catalog', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: prod._id,
        isArchived: !prod.isArchived,
        reason: 'Admin catalog cleanup (archived instead of hard-delete)',
      }),
    });
    if (res.ok) {
      await loadCatalog(selectedShopId);
    }
  };

  return (
    <div className="space-y-6" data-testid="admin-catalog-page">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">
          Admin-Assisted Catalog Management
        </h1>
        <p className="text-xs text-slate-500">
          Help local shops add bilingual names, Kannada aliases, and product metadata. Price &amp; stock changes require explicit shop authorization reference.
        </p>
      </div>

      {msg && (
        <div
          className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 border ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {msg.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
        <Store className="h-4 w-4 text-[#14532D]" />
        <select
          value={selectedShopId}
          onChange={(e) => setSelectedShopId(e.target.value)}
          className="flex-1 min-w-[220px] rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
          aria-label="Select shop for catalog management"
        >
          {shops.map((s) => (
            <option key={s._id} value={s._id}>
              {s.businessName} ({s.verificationStatus})
            </option>
          ))}
        </select>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search shop products..."
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
        />
        <button
          type="button"
          onClick={() => void loadCatalog(selectedShopId, search)}
          className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold"
        >
          Filter
        </button>
      </div>

      {/* Add Product on Behalf of Shop */}
      <form
        onSubmit={handleAddProduct}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
      >
        <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
          <Plus className="h-4 w-4 text-[#F97316]" />
          Add Product on Behalf of Selected Shop
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="English Name (e.g. Jaggery)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={newNameKn} onChange={(e) => setNewNameKn(e.target.value)} placeholder="Kannada Name (e.g. ಬೆಲ್ಲ)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={newAliases} onChange={(e) => setNewAliases(e.target.value)} placeholder="Aliases (e.g. bella, jaggery)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Brand (optional)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="Unit (kg / piece)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input value={newVariant} onChange={(e) => setNewVariant(e.target.value)} placeholder="Variant (e.g. 1 kg pack)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input required type="number" step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="Price (₹)" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input required type="number" value={newStock} onChange={(e) => setNewStock(e.target.value)} placeholder="Initial Stock" className="rounded-lg border border-slate-200 px-3 py-2" />
          <input required value={authRef} onChange={(e) => setAuthRef(e.target.value)} placeholder="Shop Authorization Ref (e.g. CALL-102)" className="rounded-lg border border-slate-200 px-3 py-2" />
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Audit reason" className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-bold">
            Add Product (Audited)
          </button>
        </div>
      </form>

      {/* Product List */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
        <h2 className="text-sm font-extrabold text-slate-900">
          Shop Catalog ({products.length})
        </h2>
        {loading ? (
          <p className="text-xs text-slate-500">Loading products...</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {products.map((p) => (
              <div key={p._id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <strong className="text-slate-900">{p.name}</strong>
                  {p.nameKn && <span className="ml-2 text-[#14532D] font-semibold">({p.nameKn})</span>}
                  {p.isArchived && <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px]">Archived</span>}
                  <p className="text-slate-500">
                    ₹{p.price} · Stock: {p.stock} {p.unit} {p.variant ? `· ${p.variant}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = window.prompt('Enter Kannada product name:', p.nameKn || '');
                      if (next !== null) void handleQuickKannadaSave(p, next);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 flex items-center gap-1"
                  >
                    <Save className="h-3 w-3" /> Kannada Name
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleArchive(p)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 flex items-center gap-1"
                  >
                    <Archive className="h-3 w-3" /> {p.isArchived ? 'Restore' : 'Archive'}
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
