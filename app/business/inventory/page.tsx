'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Product } from '@/types/product';
import { Badge } from '@/components/ui/Badge';
import { Boxes, Loader2, Store } from 'lucide-react';

export default function BusinessInventoryPage() {
  const { user } = useAuth();
  const { selectedStoreId, selectedStore } = useBusinessStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadInventory = useCallback(async () => {
    if (!selectedStoreId) {
      setProducts([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`/api/business/dashboard?storeId=${encodeURIComponent(selectedStoreId)}`);
      const data = await res.json();
      if (data.products) setProducts(data.products.filter((p: Product) => !p.isArchived));
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId]);

  useEffect(() => {
    if (user) void loadInventory();
  }, [user, loadInventory]);

  const updateProduct = async (id: string, patch: { stock?: number; availability?: string }) => {
    setSavingId(id);
    try {
      const payload =
        patch.stock !== undefined ? { ...patch, stock: Math.max(0, Math.floor(patch.stock)) } : patch;
      const res = await fetch(`/api/products/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        setProducts((prev) => prev.map((p) => (p._id === id ? { ...p, ...data.product } : p)));
      }
    } finally {
      setSavingId(null);
    }
  };

  if (!selectedStore) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-10 w-10 text-[#0f766e]" />
        <p className="text-sm font-bold text-slate-900">Register a Store First</p>
        <Link
          href="/business/stores/new"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Add New Store
        </Link>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Boxes className="h-6 w-6 text-[#0f766e]" />
          <span>Inventory Control — {selectedStore.businessName}</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Live stock, active reservations, available sellable units, and low-stock states for the selected store.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-sm">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-800 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Product Name</th>
                <th className="py-3 px-4">Current Stock</th>
                <th className="py-3 px-4">Reserved Stock</th>
                <th className="py-3 px-4">Available Stock</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Adjust / Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const reserved = p.reservedStock ?? 0;
                const available = Math.max(0, p.stock - reserved);
                return (
                  <tr key={p._id} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900">{p.name}</p>
                      <p className="text-[11px] text-slate-500">SKU: {p.sku} · {p.unit}</p>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">{p.stock}</td>
                    <td className="py-3.5 px-4 font-semibold text-amber-700">{reserved}</td>
                    <td className="py-3.5 px-4 font-bold text-emerald-700">{available}</td>
                    <td className="py-3.5 px-4">
                      <Badge
                        type={
                          p.availability === 'IN_STOCK'
                            ? 'in-stock'
                            : p.availability === 'LOW_STOCK'
                            ? 'low-stock'
                            : 'out-of-stock'
                        }
                      />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        <input
                          type="number"
                          min={0}
                          value={p.stock}
                          disabled={savingId === p._id}
                          onChange={(e) => void updateProduct(p._id, { stock: Number(e.target.value) })}
                          className="w-20 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          disabled={savingId === p._id}
                          onClick={() =>
                            void updateProduct(p._id, {
                              availability:
                                p.availability === 'UNAVAILABLE'
                                  ? p.stock > 0
                                    ? 'IN_STOCK'
                                    : 'OUT_OF_STOCK'
                                  : 'UNAVAILABLE',
                            })
                          }
                          className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {p.availability === 'UNAVAILABLE' ? 'Re-enable' : 'Mark Unavailable'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {products.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-xs text-slate-400">
                    No inventory items in {selectedStore.businessName} yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
