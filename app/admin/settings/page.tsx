'use client';

import React, { useEffect, useState } from 'react';
import { Settings, Loader2 } from 'lucide-react';

export default function AdminSettingsPage() {
  const [rules, setRules] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetch('/api/admin/business-rules')
      .then((r) => r.json())
      .then((d) => {
        if (d.rules) setRules(d.rules);
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    const res = await fetch('/api/admin/business-rules', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rules),
    });
    setSaving(false);
    if (res.ok) setMsg('Business rules saved.');
  };

  if (!rules) {
    return (
      <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" /></div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Settings className="h-6 w-6 text-[#0f766e]" />
          <span>Platform Rules & Pricing Configuration</span>
        </h1>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{msg}</div>
      )}

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-xs shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Base Delivery Fee (₹)</label>
            <input type="number" value={rules.baseDeliveryFee} onChange={(e) => setRules({ ...rules, baseDeliveryFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Express Delivery Fee (₹)</label>
            <input type="number" value={rules.expressDeliveryFee} onChange={(e) => setRules({ ...rules, expressDeliveryFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Partner Default Radius (km)</label>
            <input type="number" min={1} max={7} value={rules.partnerDefaultRadiusKm} onChange={(e) => setRules({ ...rules, partnerDefaultRadiusKm: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Partner Max Radius (km, cap 7)</label>
            <input type="number" min={1} max={7} value={rules.partnerMaxRadiusKm} onChange={(e) => setRules({ ...rules, partnerMaxRadiusKm: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
          </div>
        </div>
        <button type="submit" disabled={saving} className="rounded-full bg-[#0f766e] px-5 py-2.5 font-bold text-white hover:bg-teal-800">
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </form>
    </div>
  );
}
