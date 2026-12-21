'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Product } from '@/types/product';
import { Badge } from '@/components/ui/Badge';
import { Plus, ArrowLeft, Archive, Pencil, Upload, X, Store } from 'lucide-react';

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
  const [images, setImages] = useState<string[]>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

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
      body: JSON.stringify({ stock: safeStock }),
    });
    if (res.ok) {
      const data = await res.json();
      setProducts((prev) => prev.map((p) => (p._id === id ? data.product : p)));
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showArchived ? 'Hide Archived' : 'Show Archived'}
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center space-x-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white shadow hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add New Product</span>
          </button>
        </div>
      </div>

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
                  {p.isArchived && (
                    <span className="text-[10px] font-semibold text-slate-500">ARCHIVED</span>
                  )}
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
    </div>
  );
}
