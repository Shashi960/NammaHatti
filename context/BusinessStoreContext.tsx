'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Shop } from '@/types/shop';

interface BusinessStoreContextValue {
  stores: Shop[];
  selectedStoreId: string;
  selectedStore: Shop | null;
  setSelectedStoreId: (storeId: string) => void;
  refreshStores: () => Promise<void>;
  loading: boolean;
}

const STORAGE_KEY = 'waybasket_selected_store_id';

const BusinessStoreContext = createContext<BusinessStoreContextValue | undefined>(undefined);

export function BusinessStoreProvider({
  initialStores = [],
  children,
}: {
  initialStores?: Shop[];
  children: React.ReactNode;
}) {
  const [stores, setStores] = useState<Shop[]>(initialStores);
  const [selectedStoreId, setSelectedStoreIdState] = useState<string>(
    initialStores[0]?._id || ''
  );
  const [loading, setLoading] = useState<boolean>(false);

  const pickValidStoreId = useCallback((list: Shop[], preferred?: string | null): string => {
    if (list.length === 0) return '';
    if (preferred && list.some((s) => s._id === preferred)) {
      return preferred;
    }
    return list[0]._id;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('storeId');
    const fromStorage = window.localStorage.getItem(STORAGE_KEY);
    const chosen = pickValidStoreId(stores, fromQuery || fromStorage);
    if (chosen && chosen !== selectedStoreId) {
      setSelectedStoreIdState(chosen);
      window.localStorage.setItem(STORAGE_KEY, chosen);
    }
  }, [stores, pickValidStoreId, selectedStoreId]);

  const setSelectedStoreId = useCallback(
    (storeId: string) => {
      if (!stores.some((s) => s._id === storeId)) return;
      setSelectedStoreIdState(storeId);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, storeId);
        const url = new URL(window.location.href);
        url.searchParams.set('storeId', storeId);
        window.history.replaceState({}, '', url.toString());
      }
    },
    [stores]
  );

  const refreshStores = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/business/stores');
      const data = await res.json();
      if (res.ok && Array.isArray(data.stores)) {
        setStores(data.stores);
        const currentStored =
          typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : '';
        const nextId = pickValidStoreId(data.stores, selectedStoreId || currentStored);
        setSelectedStoreIdState(nextId);
        if (nextId && typeof window !== 'undefined') {
          window.localStorage.setItem(STORAGE_KEY, nextId);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [pickValidStoreId, selectedStoreId]);

  const selectedStore = stores.find((s) => s._id === selectedStoreId) || stores[0] || null;

  return (
    <BusinessStoreContext.Provider
      value={{
        stores,
        selectedStoreId: selectedStore?._id || '',
        selectedStore,
        setSelectedStoreId,
        refreshStores,
        loading,
      }}
    >
      {children}
    </BusinessStoreContext.Provider>
  );
}

export function useOptionalBusinessStore() {
  return useContext(BusinessStoreContext) ?? null;
}

export function useBusinessStore() {
  const ctx = useContext(BusinessStoreContext);
  if (!ctx) {
    throw new Error('useBusinessStore must be used within BusinessStoreProvider');
  }
  return ctx;
}
