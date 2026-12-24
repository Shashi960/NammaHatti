'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Product } from '@/types/product';
import { Badge } from '@/components/ui/Badge';
import { Plus, ArrowLeft, Archive, Pencil, Upload, X, Store, Search, CheckCircle2, Layers, FileSpreadsheet, Sparkles } from 'lucide-react';
import { DynamicAttributeFields } from '@/components/catalog/DynamicAttributeFields';

export default function BusinessProductsPage() {
  const { user } = useAuth();
  const { selectedStoreId, selectedStore } = useBusinessStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [price, setPrice] = useState<number>(100);
  const [discountPrice, setDiscountPrice] = useState<number | undefined>(undefined);
  const [stock, setStock] = useState<number>(20);
  const [unit, setUnit] = useState('piece');
  const [weightKg, setWeightKg] = useState<number>(0.5);
  const [lengthCm, setLengthCm] = useState<number>(10);
  const [widthCm, setWidthCm] = useState<number>(10);
  const [heightCm, setHeightCm] = useState<number>(10);
  const [sku, setSku] = useState('');
  const [customAttributes, setCustomAttributes] = useState<Record<string, any>>({});
  const [images, setImages] = useState<string[]>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  // Stage 12B: Master Catalog Selection modal
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('');
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogTotalPages, setCatalogTotalPages] = useState(1);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [selectedMasterMap, setSelectedMasterMap] = useState<
    Record<string, { priceRupees: string; stock: string }>
  >({});
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Stage 12B: Bulk Price CSV modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvPreview, setCsvPreview] = useState<any | null>(null);
  const [csvConfirmOverwrite, setCsvConfirmOverwrite] = useState(false);
  const [csvLoading, setCsvLoading] = useState(false);

  // Stage 12C: Template picker modal (populated when /api/business/templates is called)
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templatesList, setTemplatesList] = useState<any[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateRemovedIds, setTemplateRemovedIds] = useState<Record<string, boolean>>({});
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  const loadData = useCallback(async () => {
    if (!selectedStoreId) {
      setProducts([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [catRes, dashRes] = await Promise.all([
        fetch('/api/categories'),
        fetch(`/api/business/dashboard?storeId=${encodeURIComponent(selectedStoreId)}`),
      ]);
      const catData = await catRes.json();
      if (catData.categories) {
        setCategories(catData.categories);
        if (catData.categories.length > 0 && !categoryId) {
          setCategoryId(catData.categories[0].slug);
          setCategoryName(catData.categories[0].name);
        }
      }
      const dashData = await dashRes.json();
      if (dashData.products) setProducts(dashData.products);
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, categoryId]);

  useEffect(() => {
    if (user) void loadData();
  }, [user, loadData]);

  const openAddModal = () => {
    setEditingProductId(null);
    setName('');
    setBrand('');
    setDescription('');
    setPrice(100);
    setDiscountPrice(undefined);
    setStock(20);
    setUnit('piece');
    setWeightKg(0.5);
    setLengthCm(10);
    setWidthCm(10);
    setHeightCm(10);
    setSku('');
    setCustomAttributes({});
    setImages([]);
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProductId(p._id);
    setName(p.name);
    setBrand(p.brand || '');
    setDescription(p.description || '');
    setCategoryId(p.categoryId);
    setCategoryName(p.categoryName);
    setPrice(p.price);
    setDiscountPrice(p.discountPrice);
    setStock(p.stock);
    setUnit(p.unit || 'piece');
    setWeightKg(p.weightKg || 0.5);
    setLengthCm(p.dimensions?.lengthCm ?? 10);
    setWidthCm(p.dimensions?.widthCm ?? 10);
    setHeightCm(p.dimensions?.heightCm ?? 10);
    setSku(p.sku || '');
    setImages(Array.isArray(p.images) ? p.images : []);
    setError('');
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedStoreId) return;
    setError('');
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('purpose', 'store_asset');
      fd.append('storeId', selectedStoreId);
      fd.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Image upload failed');
      } else if (data.url) {
        setImages((prev) => [...prev, data.url].slice(0, 6));
      }
    } catch {
      setError('Error uploading product image');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStoreId) return;
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        storeId: selectedStoreId,
        name,
        brand: brand.trim() || undefined,
        description,
        categoryId,
        categoryName,
        price: Number(price),
        discountPrice: discountPrice ? Number(discountPrice) : undefined,
        stock: Number(stock),
        unit,
        weightKg: Number(weightKg),
        dimensions: {
          lengthCm: Number(lengthCm) || 10,
          widthCm: Number(widthCm) || 10,
          heightCm: Number(heightCm) || 10,
        },
        sku: sku || `SKU-${Date.now().toString().slice(-6)}`,
        attributes: customAttributes,
        images,
      };

      const res = await fetch(
        editingProductId ? `/api/products/${editingProductId}` : '/api/products',
        {
          method: editingProductId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save product');
        setSubmitting(false);
        return;
      }

      setModalOpen(false);
      await loadData();
    } catch {
      setError('Error saving product');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveProduct = async (p: Product) => {
    if (p.isArchived) {
      await fetch(`/api/products/${p._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isArchived: false,
          availability: p.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
        }),
      });
    } else {
      await fetch(`/api/products/${p._id}`, { method: 'DELETE' });
    }
    await loadData();
  };

  const handleUpdateStock = async (id: string, newStock: number) => {
    const safeStock = Math.max(0, Math.floor(newStock));
      const res = await fetch(`/api/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: selectedStoreId,
        stock: safeStock,
        availability: safeStock <= 0 ? 'OUT_OF_STOCK' : safeStock <= 5 ? 'LOW_STOCK' : 'IN_STOCK',
      }),
    });
    if (res.ok) await loadData();
  };

  const loadMasterCatalog = useCallback(async (qStr = catalogQuery, catStr = catalogCategory, pageNum = 1) => {
    if (!selectedStoreId) return;
    setCatalogLoading(true);
    try {
      const sp = new URLSearchParams({ storeId: selectedStoreId, limit: '25', page: String(pageNum) });
      if (qStr.trim()) sp.set('q', qStr.trim());
      if (catStr) sp.set('categoryId', catStr);
      const res = await fetch(`/api/business/master-catalog?${sp.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        setCatalogItems(data.items);
        setCatalogPage(data.page || pageNum);
        setCatalogTotalPages(data.totalPages || 1);
      }
    } finally {
      setCatalogLoading(false);
    }
  }, [selectedStoreId, catalogQuery, catalogCategory]);

  const openCatalogModal = () => {
    setError('');
    setBannerMsg('');
    setSelectedMasterMap({});
    setCatalogPage(1);
    setCatalogModalOpen(true);
    void loadMasterCatalog('', '', 1);
  };

  const toggleMasterSelect = (masterProductId: string) => {
    setSelectedMasterMap((prev) => {
      const next = { ...prev };
      if (next[masterProductId]) {
        delete next[masterProductId];
      } else {
        next[masterProductId] = { priceRupees: '', stock: '10' };
      }
      return next;
    });
  };

  const handleSaveMasterSelections = async (mode: 'draft' | 'publish') => {
    if (!selectedStoreId) return;
    const entries = Object.entries(selectedMasterMap);
    if (entries.length === 0) {
      setError('Select at least one product from the catalog');
      return;
    }
    setError('');
    setSavingCatalog(true);
    try {
      const items = entries.map(([masterProductId, vals]) => ({
        masterProductId,
        priceRupees: vals.priceRupees ? Number(vals.priceRupees) : undefined,
        stock: vals.stock ? Number(vals.stock) : 0,
        isDraft: mode === 'draft',
      }));
      const res = await fetch('/api/business/products/from-master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId: selectedStoreId, mode, items }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to add selected products');
        return;
      }
      setCatalogModalOpen(false);
      setBannerMsg(
        `Added ${data.created || 0} products (${mode === 'draft' ? 'saved as Draft — set selling price to publish' : 'published'})`
      );
      await loadData();
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleConfirmDraftPublish = async (p: Product) => {
    if (!selectedStoreId || p.price <= 0) {
      openEditModal(p);
      return;
    }
    const res = await fetch('/api/business/products/from-master', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: selectedStoreId,
        mode: 'publish',
        overwriteExisting: true,
        items: [
          {
            masterProductId: p.masterProductId,
            priceRupees: p.price,
            stock: p.stock,
            isDraft: false,
          },
        ],
      }),
    });
    if (res.ok) {
      setBannerMsg(`Published ${p.name}`);
      await loadData();
    }
  };

  const handleCsvPreviewOrImport = async (mode: 'preview' | 'import') => {
    if (!selectedStoreId || !csvText.trim()) return;
    setCsvLoading(true);
    setError('');
    try {
      const res = await fetch('/api/business/products/master-prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: selectedStoreId,
          csvText,
          mode,
          confirmOverwrite: csvConfirmOverwrite,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'CSV processing failed');
        return;
      }
      if (mode === 'preview') {
        setCsvPreview(data);
      } else {
        setCsvModalOpen(false);
        setCsvPreview(null);
        setBannerMsg(`Updated ${data.updatedCount || 0} store product prices from CSV`);
        await loadData();
      }
    } finally {
      setCsvLoading(false);
    }
  };

  const openTemplatesModal = async () => {
    if (!selectedStoreId) return;
    setTemplateModalOpen(true);
    setLoadingTemplate(true);
    setTemplateRemovedIds({});
    try {
      const res = await fetch(`/api/business/templates?storeId=${encodeURIComponent(selectedStoreId)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.templates)) {
        setTemplatesList(data.templates);
        if (data.templates.length > 0 && !selectedTemplateId) {
          setSelectedTemplateId(data.templates[0].templateId);
        }
      }
    } finally {
      setLoadingTemplate(false);
    }
  };

  const handleLoadTemplateDrafts = async () => {
    if (!selectedStoreId || !selectedTemplateId) return;
    setLoadingTemplate(true);
    setError('');
    try {
      const excludedMasterProductIds = Object.keys(templateRemovedIds).filter(
        (id) => templateRemovedIds[id]
      );
      const res = await fetch('/api/business/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: selectedStoreId,
          templateId: selectedTemplateId,
          excludedMasterProductIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load template');
        return;
      }
      setTemplateModalOpen(false);
      setBannerMsg(
        `Loaded ${data.created || 0} template products as Drafts (set selling price & stock before publishing)`
      );
      await loadData();
    } finally {
      setLoadingTemplate(false);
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

  const visibleProducts = showArchived
    ? products
    : products.filter((p) => !p.isArchived);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link
            href="/business/dashboard"
            className="inline-flex items-center space-x-1 text-xs font-semibold text-slate-500 hover:text-[#0f766e] mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {selectedStore.businessName}</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Product Catalog — {selectedStore.businessName}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Store-specific prices, discounts, package weights, dimensions, and archived items
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showArchived ? 'Hide Archived' : 'Show Archived'}
          </button>
          <button
            type="button"
            onClick={openCatalogModal}
            className="flex items-center space-x-1.5 rounded-full bg-[#14532D] px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-900"
          >
            <Layers className="h-4 w-4" />
            <span>Select from Predefined Catalog (ಪೂರ್ವನಿರ್ಧರಿತ ಪಟ್ಟಿ)</span>
          </button>
          <button
            type="button"
            onClick={() => void openTemplatesModal()}
            className="flex items-center space-x-1.5 rounded-full border border-[#A3B8A5] bg-white px-3.5 py-2 text-xs font-bold text-[#14532D] hover:bg-emerald-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>Load Shop Template</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setCsvPreview(null);
              setCsvModalOpen(true);
            }}
            className="flex items-center space-x-1.5 rounded-full border border-[#A3B8A5] bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Bulk Upload CSV</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center space-x-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white shadow hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add New Product (ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ)</span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="flex items-center justify-between rounded-xl border border-[#A3B8A5] bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-[#14532D]">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg('')} className="text-emerald-700 hover:text-emerald-950">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-sm">
        <table className="w-full text-left text-xs text-slate-600">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-800 font-semibold uppercase tracking-wider text-[10px]">
            <tr>
              <th className="py-3 px-4">Product Name</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Price</th>
              <th className="py-3 px-4">Stock Level</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Weight & Size</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleProducts.map((p) => (
              <tr key={p._id} className={`hover:bg-slate-50/60 ${p.isArchived ? 'opacity-60 bg-slate-50' : ''}`}>
                <td className="py-3.5 px-4 font-bold text-slate-900">
                  <div>{p.name}</div>
                  {p.nameKn && <div className="text-[11px] font-medium text-slate-500">{p.nameKn}</div>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {p.masterProductId && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#14532D] border border-[#D1DDD3]">
                        Master: {p.masterProductId}
                      </span>
                    )}
                    {p.isDraft && (
                      <button
                        type="button"
                        onClick={() => void handleConfirmDraftPublish(p)}
                        className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-200"
                      >
                        DRAFT — Confirm Price & Publish
                      </button>
                    )}
                    {p.isArchived && (
                      <span className="text-[10px] font-semibold text-slate-500">ARCHIVED</span>
                    )}
                  </div>
                </td>
                <td className="py-3.5 px-4">{p.categoryName}</td>
                <td className="py-3.5 px-4 font-semibold text-slate-800">
                  ₹{p.discountPrice || p.price}
                  {p.discountPrice && (
                    <span className="ml-1 text-[10px] text-slate-400 line-through">₹{p.price}</span>
                  )}
                </td>
                <td className="py-3.5 px-4">
                  <div className="flex items-center space-x-2">
                    <input
                      type="number"
                      min={0}
                      value={p.stock}
                      onChange={(e) => void handleUpdateStock(p._id, Number(e.target.value))}
                      className="w-16 rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-900"
                    />
                    <span className="text-[11px] text-slate-500">{p.unit}</span>
                  </div>
                </td>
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
                <td className="py-3.5 px-4 text-[11px]">
                  {p.weightKg} kg · {p.dimensions?.lengthCm ?? 10}×{p.dimensions?.widthCm ?? 10}×
                  {p.dimensions?.heightCm ?? 10} cm
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openEditModal(p)}
                    title="Edit product"
                    className="text-slate-500 hover:text-[#0f766e] p-1 mr-1"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  {!p.masterProductId && !p.isArchived && p.catalogSubmissionStatus !== 'PENDING_REVIEW' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await fetch(`/api/business/products/${p._id}/submit-to-catalog`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ storeId: selectedStoreId }),
                        });
                        if (r.ok) {
                          setBannerMsg(`Submitted ${p.name} for Master Catalog review`);
                          await loadData();
                        }
                      }}
                      title="Submit custom product to Master Catalog"
                      className="text-emerald-700 hover:text-emerald-900 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 border border-[#D1DDD3] mr-1"
                    >
                      Submit to Master
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleArchiveProduct(p)}
                    title={p.isArchived ? 'Restore product' : 'Archive / Remove product'}
                    className="text-slate-400 hover:text-rose-600 p-1"
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}

            {visibleProducts.length === 0 && !loading && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                  No products in {selectedStore.businessName} yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900">
                {editingProductId ? 'Edit Product' : `Add Product to ${selectedStore.businessName}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {error && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</div>}
            <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Product Title</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-slate-300 p-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Brand (optional)</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="e.g. Organic Farm, Local Roastery"
                  className="w-full rounded border border-slate-300 p-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    const cat = categories.find((c) => c.slug === e.target.value);
                    if (cat) setCategoryName(cat.name);
                  }}
                  className="w-full rounded border border-slate-300 bg-white p-2"
                >
                  {categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <DynamicAttributeFields
                categorySlug={categoryId}
                values={customAttributes}
                onChange={setCustomAttributes}
              />
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded border border-slate-300 p-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Price (₹)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Discount Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={discountPrice || ''}
                    onChange={(e) =>
                      setDiscountPrice(e.target.value ? Number(e.target.value) : undefined)
                    }
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Stock</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={stock}
                    onChange={(e) => setStock(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0.1}
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Length (cm)</label>
                  <input
                    type="number"
                    min={1}
                    value={lengthCm}
                    onChange={(e) => setLengthCm(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Width (cm)</label>
                  <input
                    type="number"
                    min={1}
                    value={widthCm}
                    onChange={(e) => setWidthCm(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Height (cm)</label>
                  <input
                    type="number"
                    min={1}
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 p-2"
                  />
                </div>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">Product Image Upload (PNG/JPEG/WebP)</span>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-teal-50 px-3 py-1 font-bold text-[#0f766e] hover:bg-teal-100">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingImg ? 'Uploading...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      disabled={uploadingImg}
                      className="hidden"
                    />
                  </label>
                </div>
                {images.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {images.map((u, idx) => (
                      <img key={`${u}-${idx}`} src={u} alt="Product" className="h-12 w-12 rounded object-cover border" />
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#0f766e] px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-2xl bg-white border border-[#A3B8A5] shadow-xl overflow-hidden my-8">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Select from Predefined Catalog (ಪೂರ್ವನಿರ್ಧರಿತ ಪಟ್ಟಿಯಿಂದ ಆಯ್ಕೆಮಾಡಿ)
                </h3>
                <p className="text-xs text-slate-500">
                  Enter your store&apos;s Selling Price (ಮಾರಾಟ ಬೆಲೆ) and Stock (ಲಭ್ಯವಿರುವ ಪ್ರಮಾಣ), or save as Draft first.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder="Search English / ಕನ್ನಡ / phonetic (e.g. akki, salt, nandini)..."
                    className="w-full rounded-lg border border-[#A3B8A5] pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <select
                  value={catalogCategory}
                  onChange={(e) => setCatalogCategory(e.target.value)}
                  className="rounded-lg border border-[#A3B8A5] px-3 py-2 text-xs"
                >
                  <option value="">All Categories</option>
                  {categories.map((c: any) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void loadMasterCatalog(catalogQuery, catalogCategory)}
                  className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-bold text-white"
                >
                  Search
                </button>
              </div>

              <div className="max-h-96 overflow-y-auto rounded-xl border border-[#D1DDD3] divide-y divide-slate-100">
                {catalogLoading ? (
                  <div className="p-6 text-center text-xs text-slate-500">Loading master catalog...</div>
                ) : catalogItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No verified master products matched.</div>
                ) : (
                  catalogItems.map((item) => {
                    const checked = Boolean(selectedMasterMap[item.masterProductId]);
                    const vals = selectedMasterMap[item.masterProductId] || { priceRupees: '', stock: '10' };
                    return (
                      <div key={item.masterProductId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 hover:bg-slate-50">
                        <label className="flex items-start gap-3 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={item.alreadyListed}
                            onChange={() => toggleMasterSelect(item.masterProductId)}
                            className="mt-1 h-4 w-4 accent-[#14532D]"
                          />
                          <div>
                            <div className="text-xs font-bold text-slate-900">
                              {item.nameEn}
                              {item.nameKn && <span className="ml-1.5 text-slate-600 font-medium">({item.nameKn})</span>}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.brand ? `${item.brand} · ` : ''}
                              {item.categoryName} · {item.packageSize || ''} {item.unit}
                              {item.alreadyListed && (
                                <span className="ml-2 inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" /> Already in store (₹{item.existingProduct?.price})
                                </span>
                              )}
                            </div>
                          </div>
                        </label>
                        {checked && !item.alreadyListed && (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              placeholder="ಮಾರಾಟ ಬೆಲೆ ₹"
                              value={vals.priceRupees}
                              onChange={(e) =>
                                setSelectedMasterMap((prev) => ({
                                  ...prev,
                                  [item.masterProductId]: { ...vals, priceRupees: e.target.value },
                                }))
                              }
                              className="w-28 rounded border border-[#A3B8A5] px-2 py-1 text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              placeholder="ಪ್ರಮಾಣ"
                              value={vals.stock}
                              onChange={(e) =>
                                setSelectedMasterMap((prev) => ({
                                  ...prev,
                                  [item.masterProductId]: { ...vals, stock: e.target.value },
                                }))
                              }
                              className="w-20 rounded border border-[#A3B8A5] px-2 py-1 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <span>Selected: {Object.keys(selectedMasterMap).length}</span>
                  <button
                    type="button"
                    disabled={catalogLoading || catalogPage <= 1}
                    onClick={() => void loadMasterCatalog(catalogQuery, catalogCategory, catalogPage - 1)}
                    className="rounded border border-[#A3B8A5] px-2 py-1 text-[11px] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="text-[11px]">
                    Page {catalogPage} / {catalogTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={catalogLoading || catalogPage >= catalogTotalPages}
                    onClick={() => void loadMasterCatalog(catalogQuery, catalogCategory, catalogPage + 1)}
                    className="rounded border border-[#A3B8A5] px-2 py-1 text-[11px] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingCatalog || Object.keys(selectedMasterMap).length === 0}
                    onClick={() => void handleSaveMasterSelections('draft')}
                    className="rounded-full border border-[#A3B8A5] bg-white px-4 py-2 text-xs font-bold text-[#14532D] hover:bg-emerald-50 disabled:opacity-50"
                  >
                    Save as Draft (ಡ್ರಾಫ್ಟ್ ಉಳಿಸಿ)
                  </button>
                  <button
                    type="button"
                    disabled={savingCatalog || Object.keys(selectedMasterMap).length === 0}
                    onClick={() => void handleSaveMasterSelections('publish')}
                    className="rounded-full bg-[#14532D] px-5 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {savingCatalog ? 'Saving...' : 'Publish Selected with Prices'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {csvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-[#A3B8A5] shadow-xl overflow-hidden my-8">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h3 className="text-base font-extrabold text-slate-900">
                Bulk Upload Store Prices CSV (ಬೃಹತ್ ಬೆಲೆ CSV)
              </h3>
              <button type="button" onClick={() => setCsvModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {error && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-700">{error}</div>}
              <div className="flex flex-wrap gap-2">
                <a
                  href={`/api/business/products/master-prices?storeId=${encodeURIComponent(selectedStoreId || '')}&draftsOnly=1`}
                  className="rounded-full border border-[#A3B8A5] bg-emerald-50 px-3.5 py-1.5 font-bold text-[#14532D]"
                >
                  Download Drafts Price CSV
                </a>
                <a
                  href={`/api/business/products/master-prices?storeId=${encodeURIComponent(selectedStoreId || '')}`}
                  className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 font-semibold text-slate-700"
                >
                  Download All Master-Linked CSV
                </a>
              </div>
              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="masterProductId,nameEn,nameKn,brand,unit,sellingPriceRupees,discountPriceRupees,stock"
                className="w-full rounded-lg border border-[#A3B8A5] p-3 font-mono text-[11px]"
              />
              {csvPreview && (
                <div className="rounded-lg border border-[#D1DDD3] bg-slate-50 p-3 space-y-2">
                  <div className="font-bold text-slate-800">
                    Valid: {csvPreview.validCount} · Will overwrite active prices: {csvPreview.overwriteCount} · Errors: {csvPreview.errorCount}
                  </div>
                  {csvPreview.overwriteCount > 0 && (
                    <label className="flex items-center gap-2 font-semibold text-amber-800">
                      <input
                        type="checkbox"
                        checked={csvConfirmOverwrite}
                        onChange={(e) => setCsvConfirmOverwrite(e.target.checked)}
                      />
                      Confirm overwriting {csvPreview.overwriteCount} existing active prices
                    </label>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={csvLoading || !csvText.trim()}
                  onClick={() => void handleCsvPreviewOrImport('preview')}
                  className="rounded-full border border-[#A3B8A5] px-4 py-2 font-bold text-[#14532D]"
                >
                  Preview CSV
                </button>
                <button
                  type="button"
                  disabled={csvLoading || !csvPreview || csvPreview.validCount === 0}
                  onClick={() => void handleCsvPreviewOrImport('import')}
                  className="rounded-full bg-[#14532D] px-5 py-2 font-bold text-white disabled:opacity-50"
                >
                  Import & Publish Prices
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {templateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-[#A3B8A5] shadow-xl overflow-hidden my-8">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h3 className="text-base font-extrabold text-slate-900">
                Load Shop Template (ಅಂಗಡಿ ಟೆಂಪ್ಲೇಟ್ ಲೋಡ್ ಮಾಡಿ)
              </h3>
              <button type="button" onClick={() => setTemplateModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {error && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-700">{error}</div>}
              {loadingTemplate ? (
                <div className="p-4 text-center text-slate-500">Loading templates...</div>
              ) : templatesList.length === 0 ? (
                <div className="p-4 text-center text-slate-500">No shop templates available yet.</div>
              ) : (
                <>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => {
                      setSelectedTemplateId(e.target.value);
                      setTemplateRemovedIds({});
                    }}
                    className="w-full rounded-lg border border-[#A3B8A5] px-3 py-2 font-semibold"
                  >
                    {templatesList.map((t: any) => (
                      <option key={t.templateId} value={t.templateId}>
                        {t.nameEn} ({t.items?.length || 0} products)
                      </option>
                    ))}
                  </select>
                  <div className="max-h-64 overflow-y-auto rounded-lg border border-[#D1DDD3] divide-y divide-slate-100">
                    {(templatesList.find((t: any) => t.templateId === selectedTemplateId)?.items || []).map((item: any) => {
                      const excluded = Boolean(templateRemovedIds[item.masterProductId]);
                      return (
                        <label key={item.masterProductId} className="flex items-center justify-between p-2.5 hover:bg-slate-50 cursor-pointer">
                          <span className={excluded ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                            {item.nameEn} {item.nameKn ? `(${item.nameKn})` : ''} · {item.unit}
                          </span>
                          <input
                            type="checkbox"
                            checked={!excluded}
                            onChange={() =>
                              setTemplateRemovedIds((prev) => ({
                                ...prev,
                                [item.masterProductId]: !prev[item.masterProductId],
                              }))
                            }
                            className="h-4 w-4 accent-[#14532D]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(false)}
                  className="rounded px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={loadingTemplate || !selectedTemplateId}
                  onClick={() => void handleLoadTemplateDrafts()}
                  className="rounded-full bg-[#14532D] px-5 py-2 font-bold text-white disabled:opacity-50"
                >
                  Load Selected as Drafts
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
