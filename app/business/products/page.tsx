'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Product } from '@/types/product';
import { Badge } from '@/components/ui/Badge';
import { Plus, ArrowLeft, Trash2, X } from 'lucide-react';

export default function BusinessProductsPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [price, setPrice] = useState<number>(100);
  const [discountPrice, setDiscountPrice] = useState<number | undefined>(undefined);
  const [stock, setStock] = useState<number>(20);
  const [unit, setUnit] = useState('piece');
  const [weightKg, setWeightKg] = useState<number>(0.5);
  const [sku, setSku] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      const [catRes, dashRes] = await Promise.all([
        fetch('/api/categories'),
        fetch('/api/business/dashboard'),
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
  };

  useEffect(() => {
    if (user) void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          categoryId,
          categoryName,
          price: Number(price),
          discountPrice: discountPrice ? Number(discountPrice) : undefined,
          stock: Number(stock),
          unit,
          weightKg: Number(weightKg),
          sku: sku || `SKU-${Date.now().toString().slice(-6)}`,
          images: imageUrl.trim() ? [imageUrl.trim()] : [],
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to add product');
        setSubmitting(false);
        return;
      }

      setShowAddModal(false);
      setName('');
      setDescription('');
      setSku('');
      setImageUrl('');
      await loadData();
    } catch {
      setError('Error adding product');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm('Are you sure you want to remove this product?')) return;
    await fetch(`/api/products/${id}`, { method: 'DELETE' });
    setProducts((prev) => prev.filter((p) => p._id !== id));
  };

  const handleUpdateStock = async (id: string, newStock: number) => {
    const res = await fetch(`/api/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stock: newStock }),
    });
    if (res.ok) {
      const data = await res.json();
      setProducts((prev) => prev.map((p) => (p._id === id ? data.product : p)));
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/business/dashboard" className="inline-flex items-center space-x-1 text-xs font-semibold text-slate-500 hover:text-[#0f766e] mb-1">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Business Dashboard</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Product Catalog
          </h1>
          <p className="text-xs text-slate-500 mt-1">Manage prices, SKUs, weights, and product listings</p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="flex items-center space-x-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white shadow hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          <span>Add New Product</span>
        </button>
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
              <th className="py-3 px-4">Weight</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.map((p) => (
              <tr key={p._id} className="hover:bg-slate-50/60">
                <td className="py-3.5 px-4 font-bold text-slate-900">{p.name}</td>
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
                <td className="py-3.5 px-4">{p.weightKg} kg</td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => void handleDeleteProduct(p._id)}
                    className="text-slate-400 hover:text-rose-600 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}

            {products.length === 0 && !loading && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                  No products added yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900">Add New Product</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            {error && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</div>}
            <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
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
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded border border-slate-300 p-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Price (₹)</label>
                  <input type="number" required min={1} value={price} onChange={(e) => setPrice(Number(e.target.value))} className="w-full rounded border border-slate-300 p-2" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Discount Price (₹)</label>
                  <input type="number" min={0} value={discountPrice || ''} onChange={(e) => setDiscountPrice(e.target.value ? Number(e.target.value) : undefined)} className="w-full rounded border border-slate-300 p-2" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Stock</label>
                  <input type="number" required min={0} value={stock} onChange={(e) => setStock(Number(e.target.value))} className="w-full rounded border border-slate-300 p-2" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit</label>
                  <input type="text" required value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full rounded border border-slate-300 p-2" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Weight (kg)</label>
                  <input type="number" step="0.1" min={0.1} value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} className="w-full rounded border border-slate-300 p-2" />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="rounded px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="rounded-full bg-[#0f766e] px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50">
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
