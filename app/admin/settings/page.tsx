'use client';

import React, { useEffect, useState } from 'react';
import { Settings, Loader2 } from 'lucide-react';

export default function AdminSettingsPage() {
  const [rules, setRules] = useState<any>(null);
  const [promoStats, setPromoStats] = useState<any>(null);
  const [tipInput, setTipInput] = useState('10, 20, 30, 50');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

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
        if (d.promoStats) setPromoStats(d.promoStats);
      });
  }, []);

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
      body: JSON.stringify({ ...rules, tipSuggestionsRupees }),
    });
    const json = await res.json();
    setSaving(false);
    if (res.ok) {
      if (json.rules) setRules(json.rules);
      setMsg(`Pricing & business rules saved cleanly (Rule Version v${json.rules?.ruleVersion}).`);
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

        <button type="submit" disabled={saving} className="rounded-full bg-[#0f766e] px-6 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Configuration (Creates New Version)'}
        </button>
      </form>
    </div>
  );
}
