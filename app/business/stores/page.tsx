'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Badge } from '@/components/ui/Badge';
import {
  Building2,
  PlusCircle,
  MapPin,
  Package,
  ClipboardList,
  Pencil,
  CheckCircle2,
  Loader2,
  Store,
} from 'lucide-react';

interface EnrichedStore {
  _id: string;
  businessName: string;
  category: string;
  address: string;
  verificationStatus: string;
  openingTime: string;
  closingTime: string;
  location?: { city?: string };
  productCount?: number;
  lowStockCount?: number;
  orderCount?: number;
  pendingOrderCount?: number;
}

export default function MyStoresPage() {
  const { selectedStoreId, setSelectedStoreId, refreshStores } = useBusinessStore();
  const [stores, setStores] = useState<EnrichedStore[]>([]);
  const [loading, setLoading] = useState(true);

  const loadStores = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/business/stores');
      const data = await res.json();
      if (res.ok && Array.isArray(data.stores)) {
        setStores(data.stores);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStores();
    void refreshStores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="h-6 w-6 text-[#0f766e]" />
            <span>My Stores</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage multiple independent stores under your WayBasket Business owner account. Each store requires independent admin verification.
          </p>
        </div>

        <Link
          href="/business/stores/new"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white shadow hover:bg-teal-800"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Add New Store</span>
        </Link>
      </div>

      {stores.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-4">
          <Store className="mx-auto h-12 w-12 text-[#0f766e]" />
          <h2 className="text-lg font-bold text-slate-900">Register Your First Store</h2>
          <p className="mx-auto max-w-md text-xs text-slate-500">
            Create your store profile, set operating hours and map coordinates, and submit for independent verification.
          </p>
          <Link
            href="/business/stores/new"
            className="inline-block rounded-full bg-[#0f766e] px-6 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
          >
            Register Store Now
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {stores.map((s) => {
            const isSelected = s._id === selectedStoreId;
            return (
              <div
                key={s._id}
                data-testid={`store-card-${s._id}`}
                className={`rounded-2xl border bg-white p-5 shadow-sm space-y-4 transition-all ${
                  isSelected ? 'border-[#0f766e] ring-2 ring-teal-500/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-extrabold text-slate-900">{s.businessName}</h2>
                      {s.verificationStatus === 'VERIFIED' ? (
                        <Badge type="verified-shop" />
                      ) : (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {s.verificationStatus === 'DRAFT' ? 'DRAFT — Submit on Dashboard' : s.verificationStatus}
                        </span>
                      )}
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                          <CheckCircle2 className="h-3 w-3" /> Selected
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{s.category}</p>
                  </div>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      {s.address} ({s.location?.city || 'City'})
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Hours: {s.openingTime} – {s.closingTime}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
                  <div>
                    <p className="font-black text-slate-900">{s.productCount ?? 0}</p>
                    <p className="text-[10px] text-slate-500">Products</p>
                  </div>
                  <div>
                    <p className="font-black text-amber-700">{s.lowStockCount ?? 0}</p>
                    <p className="text-[10px] text-slate-500">Low Stock</p>
                  </div>
                  <div>
                    <p className="font-black text-slate-900">{s.pendingOrderCount ?? 0}</p>
                    <p className="text-[10px] text-slate-500">Pending Orders</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    href={`/business/dashboard?storeId=${s._id}`}
                    onClick={() => setSelectedStoreId(s._id)}
                    className="rounded-full bg-[#0f766e] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                  >
                    Open Dashboard
                  </Link>
                  <Link
                    href={`/business/stores/edit?storeId=${s._id}`}
                    onClick={() => setSelectedStoreId(s._id)}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3 w-3" /> Edit Store
                  </Link>
                  <Link
                    href={`/business/products?storeId=${s._id}`}
                    onClick={() => setSelectedStoreId(s._id)}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Package className="h-3 w-3" /> Products
                  </Link>
                  <Link
                    href={`/business/orders?storeId=${s._id}`}
                    onClick={() => setSelectedStoreId(s._id)}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardList className="h-3 w-3" /> Orders
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
