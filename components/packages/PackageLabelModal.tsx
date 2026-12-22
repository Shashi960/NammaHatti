'use client';

import React, { useMemo } from 'react';
import { Printer, X, ShieldCheck, Package as PackageIcon } from 'lucide-react';
import { buildQrMatrix } from '@/lib/qrSvg';
import { PackageLabelData } from '@/types/package';
import { BRAND_ASSETS, BRAND_IDENTITY } from '@/lib/brand';

interface PackageLabelModalProps {
  label: PackageLabelData;
  onClose: () => void;
}

export function PackageLabelModal({ label, onClose }: PackageLabelModalProps) {
  const matrix = useMemo(() => buildQrMatrix(label.qrPayload), [label.qrPayload]);
  const quiet = 2;
  const total = matrix.length + quiet * 2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      data-testid="package-label-modal"
    >
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden print:shadow-none print:border-2 print:border-slate-900">
        {/* Toolbar (hidden during print) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 bg-slate-50 print:hidden">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <PackageIcon className="h-4 w-4 text-[#0f766e]" />
            <span>Printable Package QR Label</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              data-testid="print-label-trigger"
              className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Label</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close label modal"
              className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Label Surface (Strictly opaque ID + locality ONLY — ZERO PINs, phones, or street addresses) */}
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between border-b-2 border-[#14532D] pb-3">
            <div className="flex items-center gap-2.5">
              <img
                src={BRAND_ASSETS.icon}
                alt={label.brandName || BRAND_IDENTITY.officialName}
                className="h-9 w-9 rounded-lg border border-slate-200 bg-[#FFF8ED] p-0.5 object-contain shrink-0"
              />
              <div>
                <p className="text-base font-black tracking-tight text-[#14532D]">
                  {label.brandName || BRAND_IDENTITY.officialName}{' '}
                  <span className="text-xs font-bold text-[#087F8C]">{BRAND_IDENTITY.displayNameKn}</span>
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {BRAND_IDENTITY.taglineEn}
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="inline-block rounded bg-slate-900 px-2.5 py-1 text-xs font-black text-white">
                PKG {label.sequenceNumber} of {label.totalOrderPackages}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div
              className="rounded-xl border border-slate-300 bg-white p-2 shrink-0"
              data-testid="package-qr-svg"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox={`0 0 ${total} ${total}`}
                width="132"
                height="132"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`QR Code for ${label.packageId}`}
              >
                <rect width={total} height={total} fill="#ffffff" />
                <g fill="#111827">
                  {matrix.map((row, r) =>
                    row.map((dark, c) =>
                      dark ? <rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} /> : null
                    )
                  )}
                </g>
              </svg>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Package ID</p>
                <p className="text-sm font-black tracking-wide text-slate-900 break-all">
                  {label.packageId}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Order Reference</p>
                <p className="text-xs font-bold text-slate-800">{label.shopOrderCode}</p>
                <p className="text-[11px] text-slate-500">Checkout Ref: {label.checkoutCode}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Weight / Items</p>
                <p className="text-xs font-semibold text-slate-800">
                  {label.weightKg} kg · {label.itemCount} item(s)
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-500">Pickup Shop</p>
              <p className="font-bold text-slate-900 truncate">{label.shopName}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-500">Destination Locality</p>
              <p className="font-bold text-slate-900">
                {label.destinationLocality?.city || 'Destination Area'}
                {label.destinationLocality?.postalCode ? ` (${label.destinationLocality.postalCode})` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 border-t border-slate-100 pt-2">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0f766e] shrink-0" />
            <span>
              Opaque lookup ID only (`{label.qrPayload}`). PINs, phones &amp; street addresses omitted for privacy.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
