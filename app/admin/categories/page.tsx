'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { DynamicAttributeFields } from '@/components/catalog/DynamicAttributeFields';
import { Plus, Layers, Sliders, Eye } from 'lucide-react';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('clothing');
  const [attributes, setAttributes] = useState<any[]>([]);
  const [previewValues, setPreviewValues] = useState<Record<string, any>>({});
  const [msg, setMsg] = useState('');

  // Create category form
  const [newSlug, setNewSlug] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameKn, setNewNameKn] = useState('');
  const [parentSlug, setParentSlug] = useState('');

  // Create attribute form
  const [attrKey, setAttrKey] = useState('');
  const [labelEn, setLabelEn] = useState('');
  const [labelKn, setLabelKn] = useState('');
  const [dataType, setDataType] = useState('short_text');
  const [allowedValues, setAllowedValues] = useState('');
  const [required, setRequired] = useState(false);
  const [filterable, setFilterable] = useState(true);
  const [variantDefining, setVariantDefining] = useState(false);

  const loadAll = useCallback(async () => {
    const [cRes, aRes] = await Promise.all([
      fetch('/api/admin/categories', { cache: 'no-store' }),
      fetch(`/api/admin/category-attributes?categorySlug=${encodeURIComponent(selectedSlug)}`, { cache: 'no-store' }),
    ]);
    if (cRes.ok) {
      const cd = await cRes.json();
      setCategories(cd.categories || []);
    }
    if (aRes.ok) {
      const ad = await aRes.json();
      setAttributes(ad.attributes || []);
    }
  }, [selectedSlug]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: newSlug,
        nameEn: newNameEn,
        nameKn: newNameKn,
        parentSlug: parentSlug || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || 'Failed to create category');
      return;
    }
    setMsg(`Created category ${d.category.slug}`);
    setNewSlug('');
    setNewNameEn('');
    setNewNameKn('');
    await loadAll();
  };

  const handleCreateAttr = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/admin/category-attributes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        categorySlug: selectedSlug,
        attributeKey: attrKey,
        labelEn,
        labelKn,
        dataType,
        required,
        filterable,
        variantDefining,
        allowedValues: allowedValues.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || 'Failed to add attribute');
      return;
    }
    setMsg(`Added attribute ${d.attribute.attributeKey} to ${selectedSlug}`);
    setAttrKey('');
    setLabelEn('');
    setLabelKn('');
    setAllowedValues('');
    await loadAll();
  };

  const toggleAttrActive = async (attributeKey: string, isActive: boolean) => {
    await fetch('/api/admin/category-attributes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categorySlug: selectedSlug, attributeKey, isActive }),
    });
    await loadAll();
  };

  return (
    <div className="space-y-6 p-4 sm:p-6" data-testid="admin-categories-page">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Layers className="h-6 w-6 text-[#14532D]" />
          <span>Categories &amp; Dynamic Attributes (ವರ್ಗಗಳು ಮತ್ತು ಗುಣಲಕ್ಷಣಗಳು)</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Configure retail categories, subcategories, English/Kannada attributes, and preview dynamic product forms.
        </p>
      </div>

      {msg && (
        <div className="rounded-xl border border-[#A3B8A5] bg-emerald-50 px-4 py-2 text-xs font-semibold text-[#14532D]">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Category / Subcategory */}
        <form onSubmit={handleCreateCategory} className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-3 text-xs">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-1.5">
            <Plus className="h-4 w-4 text-[#14532D]" /> Create Category or Subcategory
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="slug (e.g. electrical-lighting)" value={newSlug} onChange={(e) => setNewSlug(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
            <select value={parentSlug} onChange={(e) => setParentSlug(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5">
              <option value="">Top-Level Category</option>
              {categories.filter((c) => !c.parentSlug).map((c) => (
                <option key={c.slug} value={c.slug}>Parent: {c.nameEn || c.name}</option>
              ))}
            </select>
            <input required placeholder="English Name" value={newNameEn} onChange={(e) => setNewNameEn(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
            <input placeholder="Kannada Name (ಕನ್ನಡ ಹೆಸರು)" value={newNameKn} onChange={(e) => setNewNameKn(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
          </div>
          <button type="submit" className="rounded-full bg-[#14532D] px-4 py-1.5 font-bold text-white">
            Save Category
          </button>
        </form>

        {/* Select Category & Add Dynamic Attribute */}
        <form onSubmit={handleCreateAttr} className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-extrabold text-slate-900 flex items-center gap-1.5">
              <Sliders className="h-4 w-4 text-[#14532D]" /> Configure Attributes
            </h2>
            <select value={selectedSlug} onChange={(e) => { setSelectedSlug(e.target.value); setPreviewValues({}); }} className="rounded-lg border border-[#14532D] px-3 py-1.5 font-bold text-[#14532D]">
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.parentSlug ? `↳ ${c.nameEn || c.name}` : c.nameEn || c.name} ({c.slug})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="attributeKey (e.g. wattage)" value={attrKey} onChange={(e) => setAttrKey(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
            <select value={dataType} onChange={(e) => setDataType(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5">
              <option value="short_text">Short Text</option>
              <option value="long_text">Long Text</option>
              <option value="integer">Integer</option>
              <option value="decimal">Decimal</option>
              <option value="boolean">Boolean</option>
              <option value="single_select">Single Select</option>
              <option value="multi_select">Multi Select</option>
              <option value="measurement">Measurement + Unit</option>
              <option value="date">Date</option>
            </select>
            <input required placeholder="English Label" value={labelEn} onChange={(e) => setLabelEn(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
            <input placeholder="Kannada Label (ಕನ್ನಡ)" value={labelKn} onChange={(e) => setLabelKn(e.target.value)} className="rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
            <input placeholder="Allowed values (comma-separated)" value={allowedValues} onChange={(e) => setAllowedValues(e.target.value)} className="col-span-2 rounded-lg border border-[#A3B8A5] px-3 py-1.5" />
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={filterable} onChange={(e) => setFilterable(e.target.checked)} /> Customer Filter</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={variantDefining} onChange={(e) => setVariantDefining(e.target.checked)} /> Variant-Defining</label>
          </div>
          <button type="submit" className="rounded-full bg-[#14532D] px-4 py-1.5 font-bold text-white">
            Add Attribute
          </button>
        </form>
      </div>

      {/* Existing Attributes + Live Form Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2 text-xs">
          <h3 className="font-extrabold text-slate-900">Configured Attributes ({attributes.length})</h3>
          <div className="divide-y divide-slate-100">
            {attributes.map((a) => (
              <div key={a.attributeKey} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <strong className="text-slate-900">{a.labelEn}</strong>
                  {a.labelKn && <span className="ml-1 text-[#14532D]">({a.labelKn})</span>}
                  <div className="text-[11px] text-slate-500">
                    key: <code>{a.attributeKey}</code> · {a.dataType} {a.required ? '· Required' : ''} {a.variantDefining ? '· Variant' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleAttrActive(a.attributeKey, !a.isActive)}
                  className={`rounded-full px-2.5 py-1 font-bold text-[10px] ${a.isActive ? 'bg-emerald-50 text-[#14532D] border border-[#A3B8A5]' : 'bg-slate-100 text-slate-500'}`}
                >
                  {a.isActive ? 'Active' : 'Inactive'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-3 text-xs">
          <h3 className="font-extrabold text-slate-900 flex items-center gap-1.5">
            <Eye className="h-4 w-4 text-[#14532D]" /> Live Generated Product Form Preview
          </h3>
          <DynamicAttributeFields
            categorySlug={selectedSlug}
            values={previewValues}
            onChange={setPreviewValues}
            definitions={attributes.filter((a) => a.isActive)}
          />
        </div>
      </div>
    </div>
  );
}
