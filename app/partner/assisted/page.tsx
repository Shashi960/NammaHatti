'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Package, MapPin, CheckCircle2, Receipt, Navigation, Upload, AlertTriangle } from 'lucide-react';
import { OrderContactButton } from '@/components/calling/OrderContactButton';

export default function PartnerAssistedTasksPage() {
  const [availableTasks, setAvailableTasks] = useState<any[]>([]);
  const [myTasks, setMyTasks] = useState<any[]>([]);
  const [receiptUploads, setReceiptUploads] = useState<Record<string, string>>({});
  const [actualSpendRupees, setActualSpendRupees] = useState<Record<string, string>>({});
  const [deliveryPins, setDeliveryPins] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadTasks = useCallback(async () => {
    const res = await fetch('/api/partner/assisted-tasks', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setAvailableTasks(d.availableTasks || []);
      setMyTasks(d.myTasks || []);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const acceptTask = async (taskId: string) => {
    setErr('');
    const res = await fetch('/api/partner/assisted-tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Could not accept task');
      return;
    }
    setMsg(`Accepted assisted task ${taskId}`);
    await loadTasks();
  };

  const uploadReceipt = async (stopId: string, file: File) => {
    setErr('');
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/assisted-shopping/uploads', { method: 'POST', body: fd });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Receipt upload failed');
      return;
    }
    setReceiptUploads((p) => ({ ...p, [stopId]: d.sha256 || d.imageUrl }));
    setMsg('Receipt uploaded and compressed securely.');
  };

  const updateStop = async (taskId: string, stopId: string, status: 'COLLECTED' | 'UNAVAILABLE' | 'PRICE_CHANGED') => {
    setErr('');
    const res = await fetch(`/api/partner/assisted-tasks/${encodeURIComponent(taskId)}/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_STOP',
        stopId,
        status,
        receiptUploadId: receiptUploads[stopId] || '',
        actualSpendPaise: actualSpendRupees[stopId] ? Math.round(Number(actualSpendRupees[stopId]) * 100) : undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Stop update failed');
      return;
    }
    setMsg(`Updated stop ${stopId} -> ${status}`);
    await loadTasks();
  };

  const completeDelivery = async (taskId: string) => {
    setErr('');
    const res = await fetch(`/api/partner/assisted-tasks/${encodeURIComponent(taskId)}/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'COMPLETE_DELIVERY',
        deliveryPin: deliveryPins[taskId] || '',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Could not complete delivery');
      return;
    }
    setMsg(`Completed assisted delivery ${taskId}!`);
    await loadTasks();
  };

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 space-y-6" data-testid="partner-assisted-page">
      <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
        <Package className="h-5 w-5 text-[#14532D]" />
        <span>Assisted Shopping Tasks (ಸಹಾಯದ ಖರೀದಿ ಕೆಲಸಗಳು)</span>
      </h1>
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{err}</div>}
      {msg && <div className="rounded-xl border border-[#A3B8A5] bg-emerald-50 p-3 text-xs text-[#14532D]">{msg}</div>}

      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">Available Assisted Tasks ({availableTasks.length})</h2>
        {availableTasks.map((t) => (
          <div key={t.taskId} className="rounded-2xl border border-[#A3B8A5] bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <strong className="text-slate-900">{t.taskId} · {t.shopStops?.length || 0} shop(s)</strong>
              <div className="text-slate-500 mt-0.5 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> Destination: {t.destinationLocality} · Deadline: {t.deadlineMinutes} mins
              </div>
              <div className="font-bold text-[#14532D] mt-1">
                Expected Earnings: ₹{Math.round((t.partnerCompensationPaise || 0) / 100)} · Funding: {t.fundingArrangement}
              </div>
            </div>
            <button type="button" onClick={() => void acceptTask(t.taskId)} className="rounded-full bg-[#14532D] px-4 py-2 font-bold text-white">
              Take Assisted Task
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">My Active Assisted Checklists ({myTasks.length})</h2>
        {myTasks.map((t) => {
          const anyCollected = (t.shopStops || []).some((s: any) => s.status === 'COLLECTED');
          const custLat = t.deliveryLocation?.coordinates?.[1];
          const custLng = t.deliveryLocation?.coordinates?.[0];
          return (
            <div key={t.taskId} className="rounded-2xl border border-[#14532D] bg-white p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span>{t.taskId} ({t.status})</span>
                <span>{t.destinationLocality}</span>
              </div>

              {(t.shopStops || []).map((s: any) => {
                const sLat = s.location?.coordinates?.[1];
                const sLng = s.location?.coordinates?.[0];
                return (
                  <div key={s.stopId} className="rounded-xl border border-[#D1DDD3] p-3 space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 font-bold text-slate-900">
                      <span>{s.merchantName} ({s.merchantType}) · Approved: ₹{Math.round((s.approvedSpendPaise || 0) / 100)}</span>
                      <span>{s.status}</span>
                    </div>
                    {(s.items || []).map((it: any) => (
                      <div key={it.itemId} className="text-slate-600">
                        • {it.productName} × {it.quantity} (Approved: ₹{Math.round((it.approvedTotalPaise || 0) / 100)})
                        {it.specifications ? ` · ${it.specifications}` : ''}
                      </div>
                    ))}
                    {s.status === 'PENDING' && t.status !== 'COMPLETED' && (
                      <div className="pt-2 space-y-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-2">
                          {sLat && sLng && (
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${sLat},${sLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-[#A3B8A5] px-3 py-1 font-bold text-[#14532D]"
                            >
                              <Navigation className="h-3 w-3" /> Navigate to Shop
                            </a>
                          )}
                          <OrderContactButton orderId={t.taskId} target="shop" stopId={s.stopId} labelEn="Call Shop" />
                          <OrderContactButton orderId={t.taskId} target="support" labelEn="Contact Support" />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {s.merchantType === 'UNREGISTERED_MERCHANT' && (
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#A3B8A5] bg-emerald-50 px-3 py-1 font-bold text-[#14532D]">
                              <Upload className="h-3 w-3" />
                              <span>{receiptUploads[s.stopId] ? 'Receipt Attached' : 'Upload Receipt'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void uploadReceipt(s.stopId, f);
                                }}
                              />
                            </label>
                          )}
                          <input
                            type="number"
                            min={1}
                            placeholder="Actual Spend ₹"
                            value={actualSpendRupees[s.stopId] || ''}
                            onChange={(e) => setActualSpendRupees((p) => ({ ...p, [s.stopId]: e.target.value }))}
                            className="w-28 rounded border border-[#A3B8A5] px-2 py-1"
                          />
                          <button
                            type="button"
                            onClick={() => void updateStop(t.taskId, s.stopId, 'COLLECTED')}
                            className="inline-flex items-center gap-1 rounded-full bg-[#14532D] px-3 py-1 font-bold text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Mark Collected
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateStop(t.taskId, s.stopId, 'UNAVAILABLE')}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-300 px-3 py-1 font-semibold text-rose-700"
                          >
                            <AlertTriangle className="h-3 w-3" /> Unavailable
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateStop(t.taskId, s.stopId, 'PRICE_CHANGED')}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-300 px-3 py-1 font-semibold text-amber-800"
                          >
                            <Receipt className="h-3 w-3" /> Price Changed
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {anyCollected && t.status !== 'COMPLETED' && (
                <div className="rounded-xl border border-[#A3B8A5] bg-emerald-50/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {custLat && custLng && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${custLat},${custLng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#A3B8A5] bg-white px-3 py-1 font-bold text-[#14532D]"
                      >
                        <Navigation className="h-3 w-3" /> Navigate to Customer
                      </a>
                    )}
                    <OrderContactButton orderId={t.taskId} target="customer" labelEn="Call Customer" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Customer Delivery PIN"
                      value={deliveryPins[t.taskId] || ''}
                      onChange={(e) => setDeliveryPins((p) => ({ ...p, [t.taskId]: e.target.value }))}
                      className="w-40 rounded border border-[#A3B8A5] bg-white px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => void completeDelivery(t.taskId)}
                      className="rounded-full bg-[#14532D] px-4 py-1.5 font-bold text-white"
                    >
                      Complete Delivery
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
