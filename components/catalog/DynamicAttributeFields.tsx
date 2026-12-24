'use client';

import React, { useEffect, useState } from 'react';

export interface CategoryAttributeDef {
  attributeKey: string;
  labelEn: string;
  labelKn?: string;
  dataType:
    | 'short_text'
    | 'long_text'
    | 'integer'
    | 'decimal'
    | 'boolean'
    | 'single_select'
    | 'multi_select'
    | 'measurement'
    | 'date';
  required?: boolean;
  allowedValues?: string[];
  minValue?: number;
  maxValue?: number;
  applicableUnits?: string[];
  variantDefining?: boolean;
  filterable?: boolean;
}

interface DynamicAttributeFieldsProps {
  categorySlug: string;
  values: Record<string, any>;
  onChange: (next: Record<string, any>) => void;
  definitions?: CategoryAttributeDef[];
}

export function DynamicAttributeFields({
  categorySlug,
  values,
  onChange,
  definitions,
}: DynamicAttributeFieldsProps) {
  const [loadedDefs, setLoadedDefs] = useState<CategoryAttributeDef[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (definitions) return;
    if (!categorySlug) {
      setLoadedDefs([]);
      return;
    }
    let active = true;
    setLoading(true);
    fetch(`/api/categories/${encodeURIComponent(categorySlug)}/attributes`)
      .then((r) => r.json())
      .then((d) => {
        if (active && Array.isArray(d.attributes)) {
          setLoadedDefs(d.attributes);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [categorySlug, definitions]);

  const defs = definitions ?? loadedDefs;
  if (loading) {
    return <p className="text-[11px] text-slate-500">Loading category attributes...</p>;
  }
  if (!defs.length) return null;

  const setField = (key: string, val: any) => {
    onChange({ ...values, [key]: val });
  };

  return (
    <div
      className="rounded-xl border border-[#D1DDD3] bg-[#F8F9F5] p-3 space-y-3"
      data-testid="dynamic-attribute-fields"
    >
      <div className="text-[11px] font-bold uppercase tracking-wider text-[#14532D]">
        Category Attributes — {categorySlug} (ವರ್ಗದ ವಿವರಗಳು)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {defs.map((def) => {
          const val = values[def.attributeKey];
          return (
            <div key={def.attributeKey} className="space-y-1 text-xs">
              <label className="block font-semibold text-slate-700">
                {def.labelEn}
                {def.labelKn ? <span className="ml-1 text-[#14532D]">({def.labelKn})</span> : null}
                {def.required && <span className="ml-1 text-rose-600">*</span>}
                {def.variantDefining && (
                  <span className="ml-1.5 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-[#14532D]">
                    Variant
                  </span>
                )}
              </label>

              {def.dataType === 'short_text' && (
                <input
                  type="text"
                  required={def.required}
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setField(def.attributeKey, e.target.value)}
                  className="w-full rounded-lg border border-[#A3B8A5] bg-white px-2.5 py-1.5 text-xs"
                />
              )}

              {def.dataType === 'long_text' && (
                <textarea
                  rows={2}
                  required={def.required}
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setField(def.attributeKey, e.target.value)}
                  className="w-full rounded-lg border border-[#A3B8A5] bg-white px-2.5 py-1.5 text-xs"
                />
              )}

              {(def.dataType === 'integer' || def.dataType === 'decimal') && (
                <input
                  type="number"
                  step={def.dataType === 'integer' ? 1 : 'any'}
                  min={def.minValue}
                  max={def.maxValue}
                  required={def.required}
                  value={val ?? ''}
                  onChange={(e) =>
                    setField(
                      def.attributeKey,
                      e.target.value === '' ? '' : Number(e.target.value)
                    )
                  }
                  className="w-full rounded-lg border border-[#A3B8A5] bg-white px-2.5 py-1.5 text-xs"
                />
              )}

              {def.dataType === 'boolean' && (
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => setField(def.attributeKey, e.target.checked)}
                    className="h-4 w-4 accent-[#14532D]"
                  />
                  <span className="text-slate-600">Yes (ಹೌದು)</span>
                </label>
              )}

              {def.dataType === 'single_select' && (
                <select
                  required={def.required}
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setField(def.attributeKey, e.target.value)}
                  className="w-full rounded-lg border border-[#A3B8A5] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Select {def.labelEn}...</option>
                  {(def.allowedValues || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              )}

              {def.dataType === 'multi_select' && (
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#A3B8A5] bg-white p-2">
                  {(def.allowedValues || []).map((opt) => {
                    const arr: string[] = Array.isArray(val) ? val : [];
                    const checked = arr.includes(opt);
                    return (
                      <label key={opt} className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked ? arr.filter((x) => x !== opt) : [...arr, opt];
                            setField(def.attributeKey, next);
                          }}
                          className="accent-[#14532D]"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {def.dataType === 'measurement' && (
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    placeholder="Value"
                    value={val?.value ?? ''}
                    onChange={(e) =>
                      setField(def.attributeKey, {
                        value: e.target.value === '' ? '' : Number(e.target.value),
                        unit: val?.unit || def.applicableUnits?.[0] || 'g',
                      })
                    }
                    className="flex-1 rounded-lg border border-[#A3B8A5] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={val?.unit || def.applicableUnits?.[0] || 'g'}
                    onChange={(e) =>
                      setField(def.attributeKey, {
                        value: val?.value ?? 0,
                        unit: e.target.value,
                      })
                    }
                    className="rounded-lg border border-[#A3B8A5] bg-white px-2 py-1.5 text-xs"
                  >
                    {(def.applicableUnits?.length ? def.applicableUnits : ['g', 'kg', 'ml', 'litre']).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {def.dataType === 'date' && (
                <input
                  type="date"
                  required={def.required}
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setField(def.attributeKey, e.target.value)}
                  className="w-full rounded-lg border border-[#A3B8A5] bg-white px-2.5 py-1.5 text-xs"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
