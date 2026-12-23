'use client';

import React, { useEffect, useState } from 'react';
import { Settings, Loader2 } from 'lucide-react';

export default function AdminSettingsPage() {
  const [rules, setRules] = useState<any>(null);
  const [promoStats, setPromoStats] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [tipInput, setTipInput] = useState('10, 20, 30, 50');
  const [changeReason, setChangeReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [previewInput, setPreviewInput] = useState({
    subtotalRupees: 295,
    shopCount: 2,
    distanceKm: 3.5,
    deliveryType: 'STANDARD' as 'STANDARD' | 'EXPRESS' | 'URGENT',
    journeyCount: 1,
    simulateFirstOrderEligible: false,
    tipRupees: 0,
  });
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    fetch('/api/admin/business-rules')
      .then((r) => r.json())
      .then((d) => {
        if (d.rules) {
          setRules(d.rules);
          if (Array.isArray(d.rules.tipSuggestionsRupees)) {
            setTipInput(d.rules.tipSuggestionsRupees.join(', '));
          }
        }
        if (d.promotionStats) setPromoStats(d.promotionStats);
        if (Array.isArray(d.pricingAuditLogs)) setAuditLogs(d.pricingAuditLogs);
      });
  }, []);

  const runPreview = async () => {
    setPreviewLoading(true);
    try {
      const res = await fetch('/api/admin/pricing-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...previewInput,
          rulesOverride: rules || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.preview) setPreviewResult(json.preview);
      else setErr(json.error || 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    const tipSuggestionsRupees = tipInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);

    const res = await fetch('/api/admin/business-rules', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...rules,
        tipSuggestionsRupees,
        expectedRuleVersion: rules.ruleVersion,
        reason: changeReason.trim() || undefined,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (res.ok) {
      if (json.rules) setRules(json.rules);
      setChangeReason('');
      setMsg(`Pricing & business rules saved cleanly (Rule Version v${json.rules?.ruleVersion}).`);
      fetch('/api/admin/business-rules')
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.pricingAuditLogs)) setAuditLogs(d.pricingAuditLogs);
        });
    } else {
      setErr(json.error || 'Failed to update business rules.');
    }
  };

  if (!rules) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Settings className="h-6 w-6 text-[#0f766e]" />
            <span>Platform Rules, Pricing & Promotions</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Active Rule Version: <strong>v{rules.ruleVersion || 1}</strong>. Updates apply only to new checkouts and never rewrite historical orders.
          </p>
        </div>
        {promoStats && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
            First-Order Promos Used: <strong>{promoStats.firstOrderRedemptionsCount || 0}</strong> · Total Subsidy Spend:{' '}
            <strong>₹{((rules.promotionSpendPaise || 0) / 100).toFixed(2)}</strong>
          </div>
        )}
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {err}
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6 text-xs shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-slate-900 mb-3">Delivery Tiers & Distance/Weight Fees</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Standard Base Fee (₹)</label>
              <input type="number" min={0} value={rules.baseDeliveryFee} onChange={(e) => setRules({ ...rules, baseDeliveryFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Express Base Fee (₹)</label>
              <input type="number" min={0} value={rules.expressDeliveryFee} onChange={(e) => setRules({ ...rules, expressDeliveryFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Platform Commission (%)</label>
              <input type="number" min={0} max={50} value={rules.platformCommissionPercent} onChange={(e) => setRules({ ...rules, platformCommissionPercent: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Shop Commission (%)</label>
              <input type="number" min={0} max={50} value={rules.shopCommissionPercent} onChange={(e) => setRules({ ...rules, shopCommissionPercent: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Partner Standard Share (%)</label>
              <input type="number" min={10} max={100} value={rules.travellerPayoutSharePercent} onChange={(e) => setRules({ ...rules, travellerPayoutSharePercent: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Extra Distance / Extra Weight (₹)</label>
              <div className="flex gap-2">
                <input type="number" min={0} value={rules.distancePerExtraKmFee} onChange={(e) => setRules({ ...rules, distancePerExtraKmFee: Number(e.target.value) })} className="w-1/2 rounded border border-slate-300 p-2" title="Per extra km fee" />
                <input type="number" min={0} value={rules.weightPerExtraKgFee} onChange={(e) => setRules({ ...rules, weightPerExtraKgFee: Number(e.target.value) })} className="w-1/2 rounded border border-slate-300 p-2" title="Per extra kg fee" />
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Urgent Dedicated Delivery Tier</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Urgent Min Fee (₹)</label>
              <input type="number" min={0} value={rules.urgentMinFee} onChange={(e) => setRules({ ...rules, urgentMinFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Urgent Max Fee (₹)</label>
              <input type="number" min={0} value={rules.urgentMaxFee} onChange={(e) => setRules({ ...rules, urgentMaxFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Urgent Per-km (₹)</label>
              <input type="number" min={0} value={rules.urgentPerKmFee} onChange={(e) => setRules({ ...rules, urgentPerKmFee: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Urgent Partner Share (%)</label>
              <input type="number" min={10} max={100} value={rules.urgentPartnerSharePercent} onChange={(e) => setRules({ ...rules, urgentPartnerSharePercent: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Delivery Promotions & Customer Tips</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(rules.firstOrderFreeDeliveryEnabled)}
                onChange={(e) =>
                  setRules({ ...rules, firstOrderFreeDeliveryEnabled: e.target.checked })
                }
              />
              <span className="font-semibold text-slate-800">
                Enable First-Order Free Standard Delivery
              </span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(rules.freeDeliveryAboveSubtotalEnabled)}
                onChange={(e) =>
                  setRules({ ...rules, freeDeliveryAboveSubtotalEnabled: e.target.checked })
                }
              />
              <span className="font-semibold text-slate-800">
                Enable Free Standard Delivery Above Threshold (strict &gt;)
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Free Delivery Threshold (₹)</label>
              <input type="number" min={0} value={rules.freeDeliveryThresholdRupees} onChange={(e) => setRules({ ...rules, freeDeliveryThresholdRupees: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Promo Budget Cap (₹, 0 = uncapped)</label>
              <input type="number" min={0} value={rules.promotionBudgetRupees} onChange={(e) => setRules({ ...rules, promotionBudgetRupees: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tip Suggestions (₹ comma separated)</label>
              <input type="text" value={tipInput} onChange={(e) => setTipInput(e.target.value)} className="w-full rounded border border-slate-300 p-2" />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Locality & Settlement Limits</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Partner Default Radius (km)</label>
              <input type="number" min={1} max={7} value={rules.partnerDefaultRadiusKm} onChange={(e) => setRules({ ...rules, partnerDefaultRadiusKm: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Partner Max Radius (km, cap 7)</label>
              <input type="number" min={1} max={7} value={rules.partnerMaxRadiusKm} onChange={(e) => setRules({ ...rules, partnerMaxRadiusKm: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Settlement Cooling Period (hrs)</label>
              <input type="number" min={0} max={168} value={rules.settlementMinEligibleHours} onChange={(e) => setRules({ ...rules, settlementMinEligibleHours: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Pilot Onboarding, Active Caps & Support Contacts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.shopOnboardingEnabled ?? true}
                onChange={(e) => setRules({ ...rules, shopOnboardingEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-800">Allow Shop Onboarding Applications</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.partnerOnboardingEnabled ?? true}
                onChange={(e) => setRules({ ...rules, partnerOnboardingEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-800">Allow Delivery Partner Onboarding Applications</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.customerOrderingEnabled ?? true}
                onChange={(e) => setRules({ ...rules, customerOrderingEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-800">Enable Customer Ordering (Checkout)</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.urgentDeliveryEnabled ?? true}
                onChange={(e) => setRules({ ...rules, urgentDeliveryEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-800">Enable Urgent Dedicated Delivery Tier</span>
            </label>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(rules.emergencyOrderingPause)}
              onChange={(e) => setRules({ ...rules, emergencyOrderingPause: e.target.checked })}
            />
            <span className="font-bold text-rose-900">
              Emergency Ordering Pause (Blocks new checkouts immediately while active deliveries continue)
            </span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Max Active Orders / Customer (0 = unlimited)</label>
              <input type="number" min={0} max={100} value={rules.maxActiveOrdersPerCustomer ?? 20} onChange={(e) => setRules({ ...rules, maxActiveOrdersPerCustomer: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Max Active Orders / Partner (0 = unlimited)</label>
              <input type="number" min={0} max={100} value={rules.maxActiveOrdersPerPartner ?? 15} onChange={(e) => setRules({ ...rules, maxActiveOrdersPerPartner: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-2" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Support Email</label>
              <input type="text" value={rules.supportEmail || ''} onChange={(e) => setRules({ ...rules, supportEmail: e.target.value })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Support Contact / Channel</label>
              <input type="text" value={rules.supportPhone || ''} onChange={(e) => setRules({ ...rules, supportPhone: e.target.value })} className="w-full rounded border border-slate-300 p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Support Hours</label>
              <input type="text" value={rules.supportHours || ''} onChange={(e) => setRules({ ...rules, supportHours: e.target.value })} className="w-full rounded border border-slate-300 p-2" />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Serviceable Localities Policy Note (Dynamic Pilot Coverage)</label>
            <input type="text" value={rules.serviceableLocalitiesNote || ''} onChange={(e) => setRules({ ...rules, serviceableLocalitiesNote: e.target.value })} className="w-full rounded border border-slate-300 p-2" />
          </div>
          <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/70">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(rules.enforceServiceableZones)}
                onChange={(e) => setRules({ ...rules, enforceServiceableZones: e.target.checked })}
              />
              <span className="font-bold text-slate-800">
                Enforce Dynamic Geographic Serviceability Zones on Checkout
              </span>
            </label>
            <p className="text-[11px] text-slate-600">
              When enabled, checkouts outside active zone coordinates and radii are rejected server-side. Leave empty &amp; unchecked for unrestricted dynamic discovery.
            </p>
            {(rules.serviceableZones || []).map((z: any, idx: number) => (
              <div key={z.zoneId || idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center bg-white p-2 rounded border border-slate-200">
                <input
                  type="text"
                  placeholder="Zone Name"
                  value={z.name || ''}
                  onChange={(e) => {
                    const next = [...(rules.serviceableZones || [])];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setRules({ ...rules, serviceableZones: next });
                  }}
                  className="sm:col-span-2 rounded border border-slate-300 p-1.5"
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Lat"
                  value={z.centerLat ?? 0}
                  onChange={(e) => {
                    const next = [...(rules.serviceableZones || [])];
                    next[idx] = { ...next[idx], centerLat: Number(e.target.value) };
                    setRules({ ...rules, serviceableZones: next });
                  }}
                  className="rounded border border-slate-300 p-1.5"
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Lng"
                  value={z.centerLng ?? 0}
                  onChange={(e) => {
                    const next = [...(rules.serviceableZones || [])];
                    next[idx] = { ...next[idx], centerLng: Number(e.target.value) };
                    setRules({ ...rules, serviceableZones: next });
                  }}
                  className="rounded border border-slate-300 p-1.5"
                />
                <input
                  type="number"
                  min={1}
                  max={100}
                  placeholder="Radius km"
                  value={z.radiusKm ?? 10}
                  onChange={(e) => {
                    const next = [...(rules.serviceableZones || [])];
                    next[idx] = { ...next[idx], radiusKm: Number(e.target.value) };
                    setRules({ ...rules, serviceableZones: next });
                  }}
                  className="rounded border border-slate-300 p-1.5"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = (rules.serviceableZones || []).filter((_: any, i: number) => i !== idx);
                    setRules({ ...rules, serviceableZones: next });
                  }}
                  className="rounded bg-rose-50 text-rose-700 px-2 py-1.5 font-semibold hover:bg-rose-100"
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                const next = [
                  ...(rules.serviceableZones || []),
                  {
                    zoneId: `zone-${Date.now()}`,
                    name: 'Pilot Zone',
                    centerLat: 14.28,
                    centerLng: 74.44,
                    radiusKm: 10,
                    isActive: true,
                  },
                ];
                setRules({ ...rules, serviceableZones: next });
              }}
              className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 font-semibold text-teal-800 hover:bg-teal-50"
            >
              + Add Serviceable Zone
            </button>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Checkout-Level & Distance Slab Pricing</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pricing Basis</label>
              <select
                value={rules.pricingBasis || 'PER_CHECKOUT_JOURNEY'}
                onChange={(e) => setRules({ ...rules, pricingBasis: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 bg-white"
              >
                <option value="PER_CHECKOUT_JOURNEY">Per Compatible Checkout / Journey</option>
                <option value="PER_SHOP_LEGACY">Legacy Per-Shop</option>
              </select>
            </div>
            <label className="flex items-center gap-2 cursor-pointer pt-5">
              <input
                type="checkbox"
                checked={Boolean(rules.distanceBasedPricingEnabled)}
                onChange={(e) => setRules({ ...rules, distanceBasedPricingEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-800">Use Distance Slabs</span>
            </label>
            <div className="flex items-center gap-3 pt-5">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.standardDeliveryEnabled !== false}
                  onChange={(e) => setRules({ ...rules, standardDeliveryEnabled: e.target.checked })}
                />
                <span>Standard</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.expressDeliveryEnabled !== false}
                  onChange={(e) => setRules({ ...rules, expressDeliveryEnabled: e.target.checked })}
                />
                <span>Priority</span>
              </label>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 text-[11px] text-slate-600">
                <tr>
                  <th className="p-2">Label</th>
                  <th className="p-2">Min km</th>
                  <th className="p-2">Max km</th>
                  <th className="p-2">Standard (₹)</th>
                  <th className="p-2">Priority (₹)</th>
                  <th className="p-2">Urgent (₹)</th>
                  <th className="p-2">Active</th>
                </tr>
              </thead>
              <tbody>
                {(rules.distanceSlabs || []).map((slab: any, idx: number) => (
                  <tr key={slab.slabId || idx} className="border-t border-slate-100">
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={slab.label || ''}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                        className="w-28 rounded border border-slate-300 p-1"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={slab.minKm ?? 0}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], minKm: Number(e.target.value) };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                        className="w-16 rounded border border-slate-300 p-1"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="∞"
                        value={slab.maxKm ?? ''}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], maxKm: e.target.value === '' ? null : Number(e.target.value) };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                        className="w-16 rounded border border-slate-300 p-1"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        placeholder="N/A"
                        value={slab.standardFeePaise !== null && slab.standardFeePaise !== undefined ? slab.standardFeePaise / 100 : ''}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], standardFeePaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                        className="w-16 rounded border border-slate-300 p-1"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        placeholder="N/A"
                        value={slab.expressFeePaise !== null && slab.expressFeePaise !== undefined ? slab.expressFeePaise / 100 : ''}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], expressFeePaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                        className="w-16 rounded border border-slate-300 p-1"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        placeholder="N/A"
                        value={slab.urgentFeePaise !== null && slab.urgentFeePaise !== undefined ? slab.urgentFeePaise / 100 : ''}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], urgentFeePaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                        className="w-16 rounded border border-slate-300 p-1"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={slab.isActive !== false}
                        onChange={(e) => {
                          const next = [...(rules.distanceSlabs || [])];
                          next[idx] = { ...next[idx], isActive: e.target.checked };
                          setRules({ ...rules, distanceSlabs: next });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Optional Commercial Fees & Partner Compensation</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(rules.customerPlatformFee?.enabled)}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      customerPlatformFee: { ...(rules.customerPlatformFee || {}), enabled: e.target.checked },
                    })
                  }
                />
                <span>Customer Platform Fee</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={rules.customerPlatformFee?.mode || 'FIXED'}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      customerPlatformFee: { ...(rules.customerPlatformFee || {}), mode: e.target.value },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                >
                  <option value="FIXED">Fixed (₹)</option>
                  <option value="PERCENT">Percent (%)</option>
                </select>
                <input
                  type="number"
                  min={0}
                  placeholder="₹ Fixed"
                  value={(rules.customerPlatformFee?.fixedPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      customerPlatformFee: { ...(rules.customerPlatformFee || {}), fixedPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  placeholder="%"
                  value={rules.customerPlatformFee?.percent ?? 0}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      customerPlatformFee: { ...(rules.customerPlatformFee || {}), percent: Number(e.target.value) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(rules.additionalPickupFee?.enabled)}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      additionalPickupFee: { ...(rules.additionalPickupFee || {}), enabled: e.target.checked },
                    })
                  }
                />
                <span>Additional Shop Pickup Fee (₹ / extra shop)</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  placeholder="₹ / extra pickup"
                  value={(rules.additionalPickupFee?.feePerExtraPickupPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      additionalPickupFee: { ...(rules.additionalPickupFee || {}), feePerExtraPickupPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Max cap (₹)"
                  value={(rules.additionalPickupFee?.maxAdditionalPickupPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      additionalPickupFee: { ...(rules.additionalPickupFee || {}), maxAdditionalPickupPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(rules.shopCommission?.enabled)}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      shopCommission: { ...(rules.shopCommission || {}), enabled: e.target.checked },
                    })
                  }
                />
                <span>Shop Commission (Deducted from Settlement)</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  placeholder="Default %"
                  value={rules.shopCommission?.defaultPercent ?? 0}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      shopCommission: { ...(rules.shopCommission || {}), defaultPercent: Number(e.target.value) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Fixed ₹"
                  value={(rules.shopCommission?.defaultFixedPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      shopCommission: { ...(rules.shopCommission || {}), defaultFixedPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(rules.partnerCompensation?.enabled)}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      partnerCompensation: { ...(rules.partnerCompensation || {}), enabled: e.target.checked },
                    })
                  }
                />
                <span>Independent Partner Compensation (Separate from Discounts)</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={0}
                  placeholder="Base ₹"
                  title="Base journey pay (₹)"
                  value={(rules.partnerCompensation?.baseJourneyPayPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      partnerCompensation: { ...(rules.partnerCompensation || {}), baseJourneyPayPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Delivery ₹"
                  title="Per delivery pay (₹)"
                  value={(rules.partnerCompensation?.perDeliveryPayPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      partnerCompensation: { ...(rules.partnerCompensation || {}), perDeliveryPayPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Pickup ₹"
                  title="Additional pickup pay (₹)"
                  value={(rules.partnerCompensation?.additionalPickupPayPaise || 0) / 100}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      partnerCompensation: { ...(rules.partnerCompensation || {}), additionalPickupPayPaise: Math.round(Number(e.target.value) * 100) },
                    })
                  }
                  className="rounded border border-slate-300 p-1"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <label className="block font-semibold text-slate-700 mb-1">Reason for Configuration Change (Recorded in Audit Log)</label>
          <input
            type="text"
            placeholder="e.g. Updated distance slabs for pilot launch"
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            className="w-full rounded border border-slate-300 p-2 mb-3"
          />
        </div>

        <button type="submit" disabled={saving} className="rounded-full bg-[#14532D] px-6 py-2.5 font-bold text-white hover:bg-emerald-900 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Configuration (Creates New Version)'}
        </button>
      </form>

      {/* Server-Authoritative Pricing Preview Calculator */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-xs shadow-sm" data-testid="admin-pricing-preview-calculator">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Server-Authoritative Pricing Preview Calculator</h2>
            <p className="text-[11px] text-slate-500">Uses the exact checkout PricingService engine with your current unsaved/saved rules.</p>
          </div>
          <button
            type="button"
            onClick={() => void runPreview()}
            disabled={previewLoading}
            className="rounded-full bg-[#087F8C] px-4 py-2 font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            {previewLoading ? 'Calculating...' : 'Calculate Preview'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Subtotal (₹)</label>
            <input type="number" min={0} value={previewInput.subtotalRupees} onChange={(e) => setPreviewInput({ ...previewInput, subtotalRupees: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-1.5" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Shops</label>
            <input type="number" min={1} max={10} value={previewInput.shopCount} onChange={(e) => setPreviewInput({ ...previewInput, shopCount: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-1.5" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Distance (km)</label>
            <input type="number" min={0} step="0.5" value={previewInput.distanceKm} onChange={(e) => setPreviewInput({ ...previewInput, distanceKm: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-1.5" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Category</label>
            <select value={previewInput.deliveryType} onChange={(e) => setPreviewInput({ ...previewInput, deliveryType: e.target.value as any })} className="w-full rounded border border-slate-300 p-1.5 bg-white">
              <option value="STANDARD">Standard Pooled</option>
              <option value="EXPRESS">Fast Priority</option>
              <option value="URGENT">Urgent Dedicated</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Journeys</label>
            <input type="number" min={1} max={10} value={previewInput.journeyCount} onChange={(e) => setPreviewInput({ ...previewInput, journeyCount: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-1.5" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tip (₹)</label>
            <input type="number" min={0} value={previewInput.tipRupees} onChange={(e) => setPreviewInput({ ...previewInput, tipRupees: Number(e.target.value) })} className="w-full rounded border border-slate-300 p-1.5" />
          </div>
        </div>

        {previewResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div><span className="text-slate-500 block">Customer Payable</span><strong className="text-sm text-slate-900">₹{(previewResult.grandTotalPaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Delivery Revenue</span><strong className="text-sm text-slate-900">₹{(previewResult.deliveryRevenuePaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Platform Fee Revenue</span><strong className="text-sm text-slate-900">₹{(previewResult.platformFeeRevenuePaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Shop Commission</span><strong className="text-sm text-slate-900">₹{(previewResult.shopCommissionRevenuePaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Shop Settlement</span><strong className="text-sm text-emerald-700">₹{(previewResult.totalShopNetPayablePaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Partner Compensation</span><strong className="text-sm text-orange-700">₹{(previewResult.totalTravellerEarningsPaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Promotion Subsidy</span><strong className="text-sm text-rose-700">₹{(previewResult.platformSubsidyPaise / 100).toFixed(2)}</strong></div>
            <div><span className="text-slate-500 block">Est. Contribution</span><strong className="text-sm text-slate-900">₹{(previewResult.estimatedContributionBeforeOpexPaise / 100).toFixed(2)}</strong></div>
          </div>
        )}
      </div>

      {auditLogs.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2 text-xs shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Pricing Configuration Audit History</h2>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {auditLogs.map((log: any, i: number) => (
              <div key={log._id || i} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                <span><strong>v{log.ruleVersion}</strong> · {log.reason}</span>
                <span className="text-slate-500">{log.adminEmail} · {new Date(log.createdAt || log.effectiveDate).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
