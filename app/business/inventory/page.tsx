'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Product } from '@/types/product';
import { Badge } from '@/components/ui/Badge';
import { Boxes, Loader2 } from 'lucide-react';

export default function BusinessInventoryPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadInventory = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/business/dashboard');
      const data = await res.json();
      if (data.products) setProducts(data.products);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadInventory();
  }, [user]);

  const updateProduct = async (id: string, patch: { stock?: number; availability?: string }) => {
    setSavingId(id);
    try {
      const res = await fetch(`/api/products/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setProducts((prev) => prev.map((p) => (p._id === id ? data.product : p)));
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Boxes className="h-6 w-6 text-[#0f766e]" />
          <span>Inventory Control</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Adjust live stock quantities or mark items temporarily unavailable.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="space-y-3">
          {products.map((p) => (
            <div key={p._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-slate-900">{p.name}</p>
                <p className="text-xs text-slate-500">SKU: {p.sku} · Stock: {p.stock} {p.unit}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  type={
                    p.availability === 'IN_STOCK'
                      ? 'in-stock'
                      : p.availability === 'LOW_STOCK'
                      ? 'low-stock'
                      : 'out-of-stock'
                  }
                />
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
            </div>
          ))}
          {products.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400">
              No inventory items yet.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
