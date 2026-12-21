'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Shield } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [shops, setShops] = useState<any[]>([]);
  const [travellers, setTravellers] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [rules, setRules] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'shops' | 'travellers' | 'users' | 'reports' | 'rules' | 'logs'
  >('overview');
  const [savingRules, setSavingRules] = useState(false);
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  const loadData = async () => {
    try {
      const [statRes, shopRes, travRes, usersRes, repRes, rulesRes, logRes] = await Promise.all([
        fetch('/api/admin/stats'),
        fetch('/api/admin/shops'),
        fetch('/api/admin/travellers'),
        fetch('/api/admin/users'),
        fetch('/api/admin/reports'),
        fetch('/api/admin/business-rules'),
        fetch('/api/admin/logs'),
      ]);

      const [statData, shopData, travData, usersData, repData, rulesData, logData] =
        await Promise.all([
          statRes.json(),
          shopRes.json(),
          travRes.json(),
          usersRes.json(),
          repRes.json(),
          rulesRes.json(),
          logRes.json(),
        ]);

      if (statData.stats) setStats(statData.stats);
      if (shopData.shops) setShops(shopData.shops);
      if (travData.travellers) setTravellers(travData.travellers);
      if (usersData.users) setUsers(usersData.users);
      if (repData.reports) setReports(repData.reports);
      if (rulesData.rules) setRules(rulesData.rules);
      if (logData.logs) setLogs(logData.logs);
    } catch (err) {
      console.error('Failed to load admin data:', err);
    }
  };

  useEffect(() => {
    if (user && user.role === 'ADMIN') {
      loadData();
    }
  }, [user]);

  const handleVerifyShop = async (shop: any, status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED') => {
    setActionError('');
    setActionSuccess('');
    try {
      const reason =
        status === 'REJECTED' || status === 'SUSPENDED'
          ? `Admin marked ${status.toLowerCase()} from dashboard`
          : undefined;
      const res = await fetch('/api/admin/verify-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: shop._id,
          status,
          reason,
          expectedReviewVersion: shop.reviewVersion,
          note: reason || `Admin updated on ${new Date().toISOString()}`,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionSuccess(`Shop status updated to ${status}`);
        await loadData();
      } else {
        setActionError(data.error || 'Failed to update shop');
      }
    } catch {
      setActionError('Network error updating shop');
    }
  };

  const handleVerifyTraveller = async (
    partnerId: string,
    status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED'
  ) => {
    setActionError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/verify-traveller', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partnerId, status }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionSuccess(`Traveller KYC updated to ${status}`);
        await loadData();
      } else {
        setActionError(data.error || 'Failed to update traveller KYC');
      }
    } catch {
      setActionError('Network error updating traveller KYC');
    }
  };

  const handleLocalityDecision = async (
    partnerId: string,
    decision: 'APPROVE_PENDING' | 'REJECT'
  ) => {
    setActionError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/update-locality', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partnerId, decision }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionSuccess(
          decision === 'APPROVE_PENDING'
            ? 'Traveller locality change approved'
            : 'Traveller locality request rejected'
        );
        await loadData();
      } else {
        setActionError(data.error || 'Failed to process locality decision');
      }
    } catch {
      setActionError('Network error updating locality');
    }
  };

  const handleToggleUserStatus = async (userId: string, status: 'ACTIVE' | 'SUSPENDED') => {
    setActionError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, status }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionSuccess(`User account marked ${status}`);
        await loadData();
      } else {
        setActionError(data.error || 'Failed to update user status');
      }
    } catch {
      setActionError('Network error updating user status');
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'INVESTIGATING' | 'RESOLVED' | 'DISMISSED'
  ) => {
    setActionError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportId,
          status,
          resolutionNote: `Reviewed by admin (${status})`,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionSuccess(`Report marked as ${status}`);
        await loadData();
      } else {
        setActionError(data.error || 'Failed to update report');
      }
    } catch {
      setActionError('Network error updating report');
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await fetch('/api/admin/business-rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rules),
      });
      if (res.ok) {
        setActionSuccess('Business rules and platform limits updated successfully');
        await loadData();
      }
    } catch {
      setActionError('Failed to save rules');
    } finally {
      setSavingRules(false);
    }
  };

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-4 space-y-3">
        <Shield className="h-10 w-10 text-rose-500" />
        <p className="font-semibold text-slate-800 text-sm">Administrator privileges required</p>
        <Link href="/login" className="text-xs font-semibold text-brand-600 underline">
          Sign In with an Administrator Account
        </Link>
      </div>
    );
  }

  const pendingShops = shops.filter((s) => s.verificationStatus === 'PENDING');
  const pendingTravellerCount = travellers.filter(
    (t) =>
      t.kyc?.status === 'PENDING' ||
      t.locality?.pendingChange?.status === 'PENDING_VERIFICATION'
  ).length;
  const pendingReportsCount = reports.filter((r) => r.status === 'PENDING').length;

  const chartData = [
    { name: 'Total GMV', amount: stats?.totalGMV || 0 },
    { name: 'Traveller Payouts', amount: stats?.totalTravellerPayouts || 0 },
    { name: 'Platform Revenue', amount: stats?.totalPlatformRevenue || 0 },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <Shield className="h-6 w-6 text-brand-600" />
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
              Admin Platform Console
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Merchant approvals, traveller KYC & locality governance, disputes, and rules
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab('shops')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'shops' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Shops ({pendingShops.length} pending)
          </button>
          <button
            onClick={() => setActiveTab('travellers')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'travellers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Travellers ({pendingTravellerCount} pending)
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Users ({users.length})
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'reports' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Reports ({pendingReportsCount})
          </button>
          <button
            onClick={() => setActiveTab('rules')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'rules' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Business Rules
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'logs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Logs ({logs.length})
          </button>
        </div>
      </div>

      {actionSuccess && (
        <div className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 border border-emerald-200">
          ✓ {actionSuccess}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800 border border-rose-200">
          {actionError}
        </div>
      )}

      {/* TAB 1: OVERVIEW & CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Total GMV</span>
              <p className="text-xl font-black text-slate-900 mt-1">₹{stats?.totalGMV || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Platform Revenue</span>
              <p className="text-xl font-black text-brand-700 mt-1">₹{stats?.totalPlatformRevenue || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Total Orders</span>
              <p className="text-xl font-black text-slate-900 mt-1">{stats?.totalOrders || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Completion Rate</span>
              <p className="text-xl font-black text-emerald-600 mt-1">{stats?.completionRate ?? 100}%</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Active Pools</span>
              <p className="text-xl font-black text-route-600 mt-1">{stats?.activePools || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Verified Stores</span>
              <p className="text-xl font-black text-emerald-700 mt-1">{stats?.verifiedShops || 0}</p>
              <span className="text-[10px] text-slate-400">of {stats?.totalShops || 0} total stores</span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Shop Owners</span>
              <p className="text-xl font-black text-slate-900 mt-1">{stats?.totalShopOwners || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Pending Shop Apps</span>
              <p className="text-xl font-black text-amber-700 mt-1">
                {(stats?.pendingShops || 0) + (stats?.underReviewShops || 0) + (stats?.additionalInfoShops || 0)}
              </p>
              <span className="text-[10px] text-slate-400">
                Draft: {stats?.draftShops || 0} · Info req: {stats?.additionalInfoShops || 0}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Staged Shop Edits</span>
              <p className="text-xl font-black text-amber-700 mt-1">{stats?.pendingShopChanges || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Rejected / Suspended</span>
              <p className="text-xl font-black text-rose-700 mt-1">
                {(stats?.rejectedShops || 0)} / {(stats?.suspendedShops || 0)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Reports / Flagged Orders</span>
              <p className="text-xl font-black text-rose-700 mt-1">
                {stats?.pendingReports || 0} / {stats?.flaggedOrders || 0}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Verified Partners</span>
              <p className="text-xl font-black text-emerald-700 mt-1">{stats?.verifiedPartners || 0}</p>
              <span className="text-[10px] text-slate-400">
                of {stats?.totalPartnerApplicants || 0} partner applicants
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Pending Partner Apps</span>
              <p className="text-xl font-black text-[#ea580c] mt-1">
                {(stats?.pendingPartners || 0) + (stats?.underReviewPartners || 0) + (stats?.additionalInfoPartners || 0)}
              </p>
              <span className="text-[10px] text-slate-400">
                Draft: {stats?.draftPartners || 0} · Info req: {stats?.additionalInfoPartners || 0}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Locality Requests</span>
              <p className="text-xl font-black text-blue-700 mt-1">{stats?.pendingLocalityChanges || 0}</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[11px] font-medium text-slate-400">Partners Rejected / Susp.</span>
              <p className="text-xl font-black text-rose-700 mt-1">
                {stats?.rejectedPartners || 0} / {stats?.suspendedPartners || 0}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-sm text-slate-900">
              Financial Breakdown (GMV, Traveller Payouts, Platform Commission)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="amount" fill="#0f766e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SHOPS VERIFICATION */}
      {activeTab === 'shops' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900">Merchant Business Verifications</h3>
              <p className="text-xs text-slate-500">Review shop authenticity and physical location before enabling orders</p>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/admin/verification"
                className="rounded-full bg-[#0f766e] px-3 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
              >
                Open Verification Workspace
              </Link>
              <span className="text-xs font-semibold text-slate-700">{shops.length} Total</span>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {shops.map((s) => (
              <div key={s._id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-sm text-slate-900">{s.businessName}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {s.category}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        s.verificationStatus === 'VERIFIED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : s.verificationStatus === 'PENDING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {s.verificationStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{s.address}, {s.location?.city}</p>
                  <p className="text-[11px] text-slate-500">
                    Contact: {s.contactName} · Phone: {s.phone} · Email: {s.email}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/shops?edit=${encodeURIComponent(s._id)}`}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Edit Details
                  </Link>
                  {['PENDING_VERIFICATION', 'UNDER_REVIEW', 'SUSPENDED'].includes(s.verificationStatus) && (
                    <button
                      type="button"
                      onClick={() => handleVerifyShop(s, 'VERIFIED')}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition-colors"
                    >
                      ✓ Approve Shop
                    </button>
                  )}
                  {s.verificationStatus !== 'REJECTED' && ['PENDING_VERIFICATION', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'].includes(s.verificationStatus) && (
                    <button
                      type="button"
                      onClick={() => handleVerifyShop(s, 'REJECTED')}
                      className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                    >
                      Reject
                    </button>
                  )}
                </div>
              </div>
            ))}

            {shops.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">
                No shops registered yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TRAVELLER KYC & LOCALITY APPROVALS */}
      {activeTab === 'travellers' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900">Traveller KYC & Residential Locality Approvals</h3>
              <p className="text-xs text-slate-500">Verify partner identity and approve residential locality centroids (5-7 km cap)</p>
            </div>
            <span className="text-xs font-semibold text-slate-700">{travellers.length} Travellers</span>
          </div>

          <div className="divide-y divide-slate-100">
            {travellers.map((t) => (
              <div key={t.user._id} className="py-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-sm text-slate-900">{t.user.name}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          t.kyc?.status === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : t.kyc?.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        KYC: {t.kyc?.status || 'PENDING'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {t.user.email} · {t.user.phone}
                    </p>
                    {t.locality ? (
                      <p className="text-xs text-slate-700">
                        Locality: <strong>{t.locality.localityName}</strong> ({t.locality.city}) · Radius: {t.locality.radiusKm} km · Status: {t.locality.verificationStatus}
                      </p>
                    ) : (
                      <p className="text-xs text-amber-700">No residential locality submitted yet</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!t.kyc?.isMissing && t.kyc?.status !== 'VERIFIED' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyTraveller(t.user._id, 'VERIFIED')}
                        className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                      >
                        ✓ Approve KYC
                      </button>
                    )}
                    {!t.kyc?.isMissing && t.kyc?.status !== 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyTraveller(t.user._id, 'REJECTED')}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        Reject KYC
                      </button>
                    )}
                  </div>
                </div>

                {t.locality?.pendingChange?.status === 'PENDING_VERIFICATION' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-amber-900">Pending Locality Change Request</p>
                      <p className="text-amber-800">
                        Requested: <strong>{t.locality.pendingChange.localityName}</strong> ({t.locality.pendingChange.city}, {t.locality.pendingChange.radiusKm} km) · Reason: {t.locality.pendingChange.reason || 'Partner requested change'}
                      </p>
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLocalityDecision(t.user._id, 'APPROVE_PENDING')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                      >
                        Approve Locality
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLocalityDecision(t.user._id, 'REJECT')}
                        className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Reject Request
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {travellers.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">
                No delivery partners registered yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: USERS */}
      {activeTab === 'users' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-800 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u._id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-bold text-slate-900">{u.name}</td>
                  <td className="py-3 px-4">{u.email}</td>
                  <td className="py-3 px-4 font-semibold">{u.role}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        u.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {u._id !== user.userId && (
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleUserStatus(u._id, u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')
                        }
                        className={`rounded px-3 py-1 font-semibold ${
                          u.status === 'ACTIVE'
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: PROBLEM REPORTS */}
      {activeTab === 'reports' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">
            Disputes & Problem Reports ({reports.length})
          </h3>
          <div className="divide-y divide-slate-100">
            {reports.map((r) => (
              <div key={r._id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-slate-900">{r.reportNumber}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                      {r.category}
                    </span>
                    <span className="rounded bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                      {r.status}
                    </span>
                  </div>
                  <p className="text-slate-700">{r.description}</p>
                  <p className="text-[11px] text-slate-400">
                    Reporter: {r.reporterName} ({r.reporterRole}) {r.orderId ? `· Order ${r.orderId}` : ''}
                  </p>
                </div>
                {r.status === 'PENDING' && (
                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResolveReport(r._id, 'RESOLVED')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveReport(r._id, 'DISMISSED')}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
            {reports.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">No problem reports filed.</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: BUSINESS RULES & CONFIG */}
      {activeTab === 'rules' && rules && (
        <form onSubmit={handleSaveRules} className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-bold text-sm text-slate-900">Dynamic Platform Fees & Matching Limits</h3>
            <p className="text-xs text-slate-500">Configurable business parameters applied system-wide without hardcoded logic</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Base Delivery Fee (₹)</label>
              <input
                type="number"
                value={rules.baseDeliveryFee}
                onChange={(e) => setRules({ ...rules, baseDeliveryFee: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Express Delivery Fee (₹)</label>
              <input
                type="number"
                value={rules.expressDeliveryFee}
                onChange={(e) => setRules({ ...rules, expressDeliveryFee: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Platform Commission (%)</label>
              <input
                type="number"
                value={rules.platformCommissionPercent}
                onChange={(e) => setRules({ ...rules, platformCommissionPercent: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Traveller Payout Share (%)</label>
              <input
                type="number"
                value={rules.travellerPayoutSharePercent}
                onChange={(e) => setRules({ ...rules, travellerPayoutSharePercent: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Partner Default Radius (km)</label>
              <input
                type="number"
                value={rules.partnerDefaultRadiusKm}
                onChange={(e) => setRules({ ...rules, partnerDefaultRadiusKm: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Partner Max Radius Cap (km)</label>
              <input
                type="number"
                max={7}
                value={rules.partnerMaxRadiusKm}
                onChange={(e) => setRules({ ...rules, partnerMaxRadiusKm: Math.min(Number(e.target.value), 7) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Order Match Radius (km)</label>
              <input
                type="number"
                value={rules.orderMatchRadiusKm}
                onChange={(e) => setRules({ ...rules, orderMatchRadiusKm: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Max Route Distance (km)</label>
              <input
                type="number"
                value={rules.maxRouteDistanceKm}
                onChange={(e) => setRules({ ...rules, maxRouteDistanceKm: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={savingRules}
              className="rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-brand-700 transition-colors disabled:opacity-50"
            >
              {savingRules ? 'Updating...' : 'Save System Rules'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 7: AUDIT LOGS */}
      {activeTab === 'logs' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-800 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Target Type</th>
                <th className="py-3 px-4">Admin Email</th>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log._id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-bold text-slate-900">{log.action}</td>
                  <td className="py-3 px-4">{log.targetType}</td>
                  <td className="py-3 px-4">{log.adminEmail}</td>
                  <td className="py-3 px-4 text-slate-400">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="py-3 px-4 font-mono text-[10px] text-slate-500 truncate max-w-xs">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}

              {logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                    No admin actions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
