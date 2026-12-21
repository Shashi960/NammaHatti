'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutGrid, ArrowRight, Loader2 } from 'lucide-react';

export default function CustomerCategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((d) => {
        if (d.categories) setCategories(d.categories);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Browse Categories</h1>
        <p className="text-xs text-slate-500 mt-1">
          Select a local category to discover verified neighbourhood shops and live inventory.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {categories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/customer/search?category=${encodeURIComponent(cat.slug)}`}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-[#0f766e] hover:shadow-md transition-all flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <div className="h-10 w-10 rounded-xl bg-teal-50 text-[#0f766e] flex items-center justify-center">
                  <LayoutGrid className="h-5 w-5" />
                </div>
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-[#0f766e] transition-colors" />
              </div>
              <div>
                <h2 className="font-bold text-sm text-slate-900">{cat.name}</h2>
                {cat.description && (
                  <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{cat.description}</p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
