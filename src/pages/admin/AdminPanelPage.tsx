import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Download, MapPin, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';

interface AdminOverviewData {
  isFounder: boolean;
  securityStatus: {
    founderEmail: string;
    founderVerified: boolean;
    mfaEnrolled: boolean;
    founderClaimedAt: string | null;
    razorpayConfigured: boolean;
    webhookSecretConfigured: boolean;
    instantUpiFallbackActive?: boolean;
  };
  kpis: {
    totalCustomers: number;
    totalRestaurants: number;
    activeRestaurants: number;
    pendingApplications: number;
    totalOrders: number;
    todayOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    totalPartners: number;
    activePartners: number;
    subscriptionRevenueInr: number;
    monthlyRevenueInr: number;
    monthlyOrderGmvInr: number;
    monthlySubRevenueInr: number;
    overdueSubscriptions: number;
    pendingSubscriptions: number;
    paymentFailures: number;
    openComplaints: number;
    orderGrossVolumeInr: number;
  };
  users: Array<{
    id: number;
    email: string;
    fullName: string;
    role: string;
    isActive: boolean;
    isFounderVerified?: boolean;
  }>;
  restaurants: Array<{
    id: number;
    ownerUserId: number | null;
    name: string;
    city: string;
    status: string;
    isApproved: boolean;
    deliveryMode: string;
    commissionRate: number;
    rating: number;
  }>;
  applications: Array<{
    id: number;
    restaurantName: string;
    ownerName: string;
    mobile: string;
    city: string;
    fssaiNumber: string;
    status: string;
  }>;
  orders: Array<{
    id: number;
    orderNumber: string;
    restaurantId: number;
    deliveryPartnerId: number | null;
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    grandTotalInr: number;
    createdAt: string;
  }>;
  deliveryPartners: Array<{
    id: number;
    fullName: string;
    mobile: string;
    vehicleNumber: string;
    zoneName: string;
    isOnline: boolean;
    isApproved: boolean;
    approvalStatus: string;
    totalDeliveries: number;
  }>;
  activeLocations: Array<{
    id: number;
    orderId: number;
    deliveryPartnerId: number;
    lat: number;
    lng: number;
    speedKmh: number;
    recordedAt: string;
  }>;
  subscriptionPlans: Array<{
    id: number;
    name: string;
    billingCycle: string;
    priceInr: number;
    durationDays: number;
    gracePeriodDays: number;
  }>;
  subscriptions: Array<{
    id: number;
    restaurantId: number;
    planId: number;
    status: string;
    paymentStatus: string;
    expiryDate: string;
    amountInr: number;
  }>;
  coupons: Array<{ id: number; code: string; title: string; discountValue: number; minOrderInr: number }>;
  zones: Array<{ id: number; name: string; city: string; radiusKm: number; baseDeliveryFeeInr: number }>;
  banners: Array<{ id: number; title: string; subtitle: string; placement: string }>;
  categories: Array<{ id: number; name: string; slug: string }>;
  cuisines: Array<{ id: number; name: string; slug: string }>;
  refunds: Array<{ id: number; orderId: number; amountInr: number; reason: string; status: string }>;
  tickets: Array<{ id: number; subject: string; category: string; message: string; status: string; adminReply: string }>;
  payments: Array<{ id: number; orderId: number; amountInr: number; gateway: string; status: string; codReconciled: boolean }>;
  auditLogs: Array<{ id: number; actorEmail: string; action: string; entityType: string; entityId: string; createdAt: string }>;
  settings: Record<string, string>;
}

export const AdminPanelPage: React.FC = () => {
  const { dbUser, openAuthModal } = useAuth();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [tab, setTab] = useState<
    'overview' | 'restaurants' | 'subscriptions' | 'orders' | 'delivery' | 'growth' | 'governance'
  >('overview');

  // Date filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Forms state
  const [newRest, setNewRest] = useState({
    name: '',
    address: '',
    city: 'Himatnagar',
    cuisine: 'Gujarati',
    fssaiNumber: '',
    ownerEmail: '',
  });
  const [ownerAssignEmail, setOwnerAssignEmail] = useState<Record<number, string>>({});
  const [appRejectReason, setAppRejectReason] = useState<Record<number, string>>({});
  const [partnerRejectReason, setPartnerRejectReason] = useState<Record<number, string>>({});

  const [newPlan, setNewPlan] = useState({
    name: '',
    billingCycle: 'monthly',
    priceInr: '1499',
    durationDays: '30',
    gracePeriodDays: '5',
  });
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    title: '',
    discountType: 'flat',
    discountValue: '50',
    minOrderInr: '199',
  });
  const [newZone, setNewZone] = useState({
    name: '',
    city: 'Himatnagar',
    district: 'Sabarkantha',
    baseDeliveryFeeInr: '25',
  });
  const [newBanner, setNewBanner] = useState({
    title: '',
    subtitle: '',
    ctaText: 'Order Now',
    ctaLink: '/restaurants',
  });
  const [newCatName, setNewCatName] = useState('');
  const [newCuisineName, setNewCuisineName] = useState('');

  const [ticketReply, setTicketReply] = useState<Record<number, string>>({});
  const [assignPartnerSelect, setAssignPartnerSelect] = useState<Record<number, string>>({});
  const [settingsForm, setSettingsForm] = useState<Record<string, string>>({});

  const loadAdmin = useCallback(async () => {
    if (!dbUser) {
      setLoading(false);
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const query = qs.toString() ? `?${qs.toString()}` : '';
      const res = await authFetch(`/api/admin/overview${query}`);
      const json = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setError(json.error || 'Founder or Admin authorization required.');
        setData(null);
      } else {
        setError('');
        setData(json);
        setSettingsForm(json.settings ?? {});
      }
    } catch {
      setError('Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [dbUser, fromDate, toDate]);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Order Number', 'Status', 'Payment Method', 'Payment Status', 'Grand Total INR', 'Created At'].join(','),
      ...data.orders.map((o) =>
        [o.orderNumber, o.status, o.paymentMethod, o.paymentStatus, o.grandTotalInr, o.createdAt].join(','),
      ),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taqvion-orders-export.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">
          TAQVION Founder &amp; Super Admin Console
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Restricted to the authorized TAQVION Founder and platform administrators.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In to Founder Console
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-10">
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center bg-white rounded-xl border border-slate-200 my-8">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h1 className="mt-3 font-display text-xl font-bold text-[#071B3A]">Access Denied</h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
      </div>
    );
  }

  const { kpis, securityStatus, isFounder } = data;
  const restNameMap = new Map(data.restaurants.map((r) => [r.id, r.name]));
  const userEmailMap = new Map(data.users.map((u) => [u.id, u.email]));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="bg-[#071B3A] text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#12D9FF] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Platform Governance · Role: {dbUser.role.toUpperCase()}
            {securityStatus.founderVerified ? ' · Verified Founder UID Locked' : ''}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">
            TAQVION FOOD Founder &amp; Super Admin Center
          </h1>
          <p className="mt-1 text-xs text-white/75">
            Authorized Founder: {securityStatus.founderEmail} · MFA:{' '}
            {securityStatus.mfaEnrolled ? 'Enrolled' : 'Recommended in Firebase Auth'} ·
            UPI Instant QR: Ready · Razorpay Live:{' '}
            {securityStatus.razorpayConfigured ? 'Ready' : 'Auto-Fallback Active'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#12D9FF] text-[#071B3A] text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Orders CSV
          </button>
          <button
            type="button"
            onClick={loadAdmin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/25 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-xl bg-white border border-[#12D9FF] px-4 py-2.5 text-xs font-semibold text-[#071B3A]">
          {actionMsg}
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Overview & Analytics' },
          { id: 'restaurants', label: `Restaurants (${data.restaurants.length})` },
          { id: 'subscriptions', label: `Subscriptions (${data.subscriptions.length})` },
          { id: 'orders', label: `Orders & Refunds (${data.orders.length})` },
          { id: 'delivery', label: `Delivery Fleet (${data.deliveryPartners.length})` },
          { id: 'growth', label: 'Growth, Zones & Support' },
          { id: 'governance', label: 'Users, Settings & Logs' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id
                ? 'bg-[#071B3A] text-white'
                : 'bg-white text-[#152238] border border-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-bold text-[#071B3A]">Filter Analytics Date Range</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 rounded border border-slate-200"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 rounded border border-slate-200"
              />
              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                  className="px-3 py-1.5 rounded border border-slate-200 font-semibold cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 tabular-nums">
            {[
              { label: 'Customers', value: kpis.totalCustomers },
              { label: 'Active Kitchens', value: `${kpis.activeRestaurants}/${kpis.totalRestaurants}` },
              { label: 'Pending Applications', value: kpis.pendingApplications },
              { label: 'Active Riders', value: `${kpis.activePartners}/${kpis.totalPartners}` },
              { label: 'Monthly Revenue', value: `₹${kpis.monthlyRevenueInr}` },
              { label: 'Order GMV (Filtered)', value: `₹${kpis.orderGrossVolumeInr}` },
              { label: 'Subscription Revenue', value: `₹${kpis.subscriptionRevenueInr}` },
              { label: 'Overdue / Grace Subs', value: kpis.overdueSubscriptions },
              { label: 'Today Orders', value: kpis.todayOrders },
              { label: 'Delivered / Cancelled', value: `${kpis.completedOrders} / ${kpis.cancelledOrders}` },
              { label: 'Payment Failures', value: kpis.paymentFailures },
              { label: 'Open Support Tickets', value: kpis.openComplaints },
            ].map((k) => (
              <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-4">
                <span className="text-xs text-slate-500 block">{k.label}</span>
                <span className="mt-1 font-display text-xl font-bold text-[#071B3A] block">
                  {k.value}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">
              Order Status Breakdown
            </h2>
            <div className="mt-4 space-y-3">
              {[
                { label: 'Completed Deliveries', count: kpis.completedOrders },
                {
                  label: 'Active / In-Progress',
                  count: Math.max(0, kpis.totalOrders - kpis.completedOrders - kpis.cancelledOrders),
                },
                { label: 'Cancelled Orders', count: kpis.cancelledOrders },
              ].map((bar) => {
                const pct =
                  kpis.totalOrders > 0 ? Math.round((bar.count / kpis.totalOrders) * 100) : 0;
                return (
                  <div key={bar.label} className="space-y-1 text-xs tabular-nums">
                    <div className="flex justify-between font-semibold text-[#071B3A]">
                      <span>{bar.label}</span>
                      <span>
                        {bar.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-[#071B3A]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: RESTAURANTS & APPLICATIONS */}
      {tab === 'restaurants' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">
              Restaurant Onboarding Applications ({data.applications.length})
            </h2>
            {data.applications.length === 0 ? (
              <p className="text-sm text-slate-500">No applications in queue.</p>
            ) : (
              data.applications.map((app) => (
                <div
                  key={app.id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row justify-between gap-4 text-xs"
                >
                  <div>
                    <strong className="text-sm text-[#071B3A]">{app.restaurantName}</strong>
                    <p className="text-slate-600 mt-0.5">
                      Owner: {app.ownerName} · {app.mobile} · {app.city} · FSSAI: {app.fssaiNumber}
                    </p>
                    <p className="mt-1 font-mono uppercase text-[#071B3A]">Status: {app.status}</p>
                  </div>
                  {['submitted', 'under_review'].includes(app.status) && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        type="text"
                        placeholder="Rejection reason..."
                        value={appRejectReason[app.id] ?? ''}
                        onChange={(e) =>
                          setAppRejectReason((p) => ({ ...p, [app.id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/applications/${app.id}/review`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'approved' }),
                          });
                          setActionMsg(`${app.restaurantName} approved & activated.`);
                          void loadAdmin();
                        }}
                        className="px-4 py-2 rounded-lg bg-[#071B3A] text-white font-bold cursor-pointer"
                      >
                        Approve &amp; Activate
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/applications/${app.id}/review`, {
                            method: 'POST',
                            body: JSON.stringify({
                              decision: 'rejected',
                              rejectionReason:
                                appRejectReason[app.id]?.trim() || 'FSSAI or KYC verification incomplete',
                            }),
                          });
                          setActionMsg(`${app.restaurantName} rejected.`);
                          void loadAdmin();
                        }}
                        className="px-4 py-2 rounded-lg border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">
              Manage Restaurants, Owners &amp; Delivery Modes
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Restaurant</th>
                    <th className="py-2 pr-4">Owner Email</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Delivery Mode</th>
                    <th className="py-2 pr-4">Comm %</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.restaurants.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4">
                        <strong className="text-[#071B3A] block">{r.name}</strong>
                        <span className="text-slate-500">{r.city}</span>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-1">
                          <input
                            type="email"
                            placeholder={
                              r.ownerUserId ? userEmailMap.get(r.ownerUserId) || 'Linked' : 'Assign email...'
                            }
                            value={ownerAssignEmail[r.id] ?? ''}
                            onChange={(e) =>
                              setOwnerAssignEmail((p) => ({ ...p, [r.id]: e.target.value }))
                            }
                            className="w-40 px-2 py-1 rounded border border-slate-200"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const email = ownerAssignEmail[r.id]?.trim();
                              if (!email) return;
                              const res = await authFetch(`/api/admin/restaurants/${r.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ ownerEmail: email }),
                              });
                              const body = (await res.json()) as { error?: string };
                              setActionMsg(res.ok ? `Owner assigned to ${r.name}.` : body.error || 'Failed');
                              void loadAdmin();
                            }}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 font-semibold cursor-pointer"
                          >
                            Link
                          </button>
                        </div>
                      </td>
                      <td className="py-3 pr-4 uppercase">{r.status}</td>
                      <td className="py-3 pr-4">
                        <select
                          aria-label={`Delivery mode for ${r.name}`}
                          value={r.deliveryMode}
                          onChange={async (e) => {
                            await authFetch(`/api/admin/restaurants/${r.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ deliveryMode: e.target.value }),
                            });
                            void loadAdmin();
                          }}
                          className="px-2 py-1 rounded border border-slate-200"
                        >
                          <option value="platform">Platform Riders</option>
                          <option value="restaurant">Own Staff</option>
                          <option value="both">Both Allowed</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          disabled={!isFounder}
                          defaultValue={r.commissionRate}
                          onBlur={async (e) => {
                            const val = Number(e.target.value);
                            if (val === r.commissionRate) return;
                            await authFetch(`/api/admin/restaurants/${r.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ commissionRate: val }),
                            });
                            void loadAdmin();
                          }}
                          className="w-14 px-2 py-1 rounded border border-slate-200 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/restaurants/${r.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: r.status === 'approved' ? 'suspended' : 'approved',
                              }),
                            });
                            void loadAdmin();
                          }}
                          className="px-3 py-1 rounded border border-slate-200 font-semibold cursor-pointer"
                        >
                          {r.status === 'approved' ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await authFetch('/api/admin/restaurants', {
                  method: 'POST',
                  body: JSON.stringify(newRest),
                });
                if (res.ok) {
                  setNewRest({
                    name: '',
                    address: '',
                    city: 'Himatnagar',
                    cuisine: 'Gujarati',
                    fssaiNumber: '',
                    ownerEmail: '',
                  });
                  setActionMsg('Restaurant created manually.');
                  void loadAdmin();
                }
              }}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-6 gap-2"
            >
              <input
                type="text"
                placeholder="New Restaurant Name *"
                value={newRest.name}
                onChange={(e) => setNewRest((p) => ({ ...p, name: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="text"
                placeholder="Address *"
                value={newRest.address}
                onChange={(e) => setNewRest((p) => ({ ...p, address: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="text"
                placeholder="City"
                value={newRest.city}
                onChange={(e) => setNewRest((p) => ({ ...p, city: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="text"
                placeholder="FSSAI No."
                value={newRest.fssaiNumber}
                onChange={(e) => setNewRest((p) => ({ ...p, fssaiNumber: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="email"
                placeholder="Owner Email (opt)"
                value={newRest.ownerEmail}
                onChange={(e) => setNewRest((p) => ({ ...p, ownerEmail: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Create Kitchen
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: SUBSCRIPTIONS */}
      {tab === 'subscriptions' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#071B3A]">
                Restaurant Subscriptions &amp; Rent Ledger
              </h2>
              <button
                type="button"
                onClick={async () => {
                  const res = await authFetch('/api/admin/subscriptions/check-expiries', {
                    method: 'POST',
                  });
                  const json = (await res.json()) as { updatedCount?: number };
                  setActionMsg(`Expiry sweep completed (${json.updatedCount ?? 0} updated).`);
                  void loadAdmin();
                }}
                className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Run Automatic Expiry Check
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Restaurant</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Payment</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Expiry</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.subscriptions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 pr-4 font-bold text-[#071B3A]">
                        {restNameMap.get(s.restaurantId) ?? `Kitchen #${s.restaurantId}`}
                      </td>
                      <td className="py-3 pr-4 uppercase">{s.status}</td>
                      <td className="py-3 pr-4 uppercase">{s.paymentStatus}</td>
                      <td className="py-3 pr-4 font-bold">₹{s.amountInr}</td>
                      <td className="py-3 pr-4">
                        {new Date(s.expiryDate).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/subscriptions/${s.id}/send-reminder`, {
                              method: 'POST',
                            });
                            setActionMsg('Renewal reminder notification sent to restaurant owner.');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-[#071B3A] font-semibold cursor-pointer"
                        >
                          <Bell className="w-3 h-3" />
                          Remind
                        </button>
                        {isFounder && (
                          <button
                            type="button"
                            onClick={async () => {
                              await authFetch(`/api/admin/subscriptions/${s.id}/verify-payment`, {
                                method: 'POST',
                                body: JSON.stringify({ paymentMethod: 'upi' }),
                              });
                              setActionMsg('Subscription payment verified & kitchen renewed.');
                              void loadAdmin();
                            }}
                            className="px-3 py-1.5 rounded bg-[#12D9FF] text-[#071B3A] font-bold cursor-pointer"
                          >
                            Mark Paid &amp; Renew
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {isFounder && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await authFetch('/api/admin/subscriptions/plans', {
                  method: 'POST',
                  body: JSON.stringify({
                    ...newPlan,
                    priceInr: Number(newPlan.priceInr),
                    durationDays: Number(newPlan.durationDays),
                    gracePeriodDays: Number(newPlan.gracePeriodDays),
                    features: ['0% Commission', 'Live Order Console'],
                  }),
                });
                setNewPlan({
                  name: '',
                  billingCycle: 'monthly',
                  priceInr: '1499',
                  durationDays: '30',
                  gracePeriodDays: '5',
                });
                void loadAdmin();
              }}
              className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-5 gap-3"
            >
              <input
                type="text"
                placeholder="New Plan Name *"
                value={newPlan.name}
                onChange={(e) => setNewPlan((p) => ({ ...p, name: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <select
                value={newPlan.billingCycle}
                onChange={(e) => setNewPlan((p) => ({ ...p, billingCycle: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="custom">Custom</option>
              </select>
              <input
                type="number"
                placeholder="Price INR"
                value={newPlan.priceInr}
                onChange={(e) => setNewPlan((p) => ({ ...p, priceInr: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="number"
                placeholder="Duration Days"
                value={newPlan.durationDays}
                onChange={(e) => setNewPlan((p) => ({ ...p, durationDays: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Add Subscription Plan
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 4: ORDERS & REFUNDS */}
      {tab === 'orders' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">
              Live Order Monitor &amp; Manual Dispatch
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Order</th>
                    <th className="py-2 pr-4">Kitchen</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Payment</th>
                    <th className="py-2 pr-4">Total</th>
                    <th className="py-2">Manual Assign Rider</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 pr-4 font-bold text-[#071B3A]">{o.orderNumber}</td>
                      <td className="py-3 pr-4">{restNameMap.get(o.restaurantId)}</td>
                      <td className="py-3 pr-4 uppercase">{o.status.replaceAll('_', ' ')}</td>
                      <td className="py-3 pr-4">
                        {o.paymentMethod.toUpperCase()} ({o.paymentStatus})
                      </td>
                      <td className="py-3 pr-4 font-bold">₹{o.grandTotalInr}</td>
                      <td className="py-3 flex items-center gap-2">
                        <select
                          aria-label={`Assign rider to ${o.orderNumber}`}
                          value={assignPartnerSelect[o.id] ?? String(o.deliveryPartnerId ?? '')}
                          onChange={(e) =>
                            setAssignPartnerSelect((p) => ({ ...p, [o.id]: e.target.value }))
                          }
                          className="px-2 py-1 rounded border border-slate-200"
                        >
                          <option value="">Select Rider...</option>
                          {data.deliveryPartners
                            .filter((dp) => dp.isApproved)
                            .map((dp) => (
                              <option key={dp.id} value={dp.id}>
                                {dp.fullName}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            const pId = Number(assignPartnerSelect[o.id]);
                            if (!pId) return;
                            await authFetch(`/api/admin/orders/${o.id}/assign-partner`, {
                              method: 'POST',
                              body: JSON.stringify({ partnerId: pId }),
                            });
                            void loadAdmin();
                          }}
                          className="px-2.5 py-1 rounded bg-[#071B3A] text-white font-semibold cursor-pointer"
                        >
                          Assign
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#071B3A]">
                Refund Requests ({data.refunds.length})
              </h3>
              {data.refunds.map((rf) => (
                <div
                  key={rf.id}
                  className="p-3 rounded-lg border border-slate-200 text-xs flex justify-between gap-2"
                >
                  <div>
                    <strong className="text-[#071B3A]">
                      Order #{rf.orderId} · ₹{rf.amountInr}
                    </strong>
                    <p className="text-slate-600">{rf.reason}</p>
                    <p className="uppercase font-mono text-slate-500">{rf.status}</p>
                  </div>
                  {rf.status === 'requested' && isFounder && (
                    <div className="flex gap-2 items-center shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/refunds/${rf.id}/process`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'refunded' }),
                          });
                          void loadAdmin();
                        }}
                        className="px-3 py-1.5 rounded bg-[#071B3A] text-white font-bold cursor-pointer"
                      >
                        Issue Refund
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/refunds/${rf.id}/process`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'rejected' }),
                          });
                          void loadAdmin();
                        }}
                        className="px-2.5 py-1.5 rounded border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#071B3A]">
                COD Cash Reconciliation ({data.payments.filter((p) => p.gateway === 'cod').length})
              </h3>
              {data.payments
                .filter((p) => p.gateway === 'cod')
                .map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-lg border border-slate-200 text-xs flex justify-between items-center"
                  >
                    <div>
                      <strong>
                        Order #{p.orderId} · ₹{p.amountInr}
                      </strong>
                      <p className="text-slate-500 uppercase">{p.status}</p>
                    </div>
                    {!p.codReconciled ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/payments/${p.id}/reconcile-cod`, {
                            method: 'POST',
                          });
                          void loadAdmin();
                        }}
                        className="px-3 py-1.5 rounded bg-[#12D9FF] text-[#071B3A] font-bold cursor-pointer"
                      >
                        Reconcile Cash
                      </button>
                    ) : (
                      <span className="font-semibold text-emerald-700">Reconciled</span>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: DELIVERY PARTNERS & LIVE GPS MONITOR */}
      {tab === 'delivery' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">
              Delivery Partner Fleet &amp; Applications
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Rider</th>
                    <th className="py-2 pr-4">Mobile</th>
                    <th className="py-2 pr-4">Vehicle / Zone</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.deliveryPartners.map((dp) => (
                    <tr key={dp.id}>
                      <td className="py-3 pr-4 font-bold text-[#071B3A]">{dp.fullName}</td>
                      <td className="py-3 pr-4">{dp.mobile}</td>
                      <td className="py-3 pr-4">
                        {dp.vehicleNumber} · {dp.zoneName}
                      </td>
                      <td className="py-3 pr-4 uppercase">
                        {dp.approvalStatus} · {dp.isOnline ? 'Online' : 'Offline'}
                      </td>
                      <td className="py-3 flex flex-wrap gap-2">
                        {!dp.isApproved ? (
                          <>
                            <input
                              type="text"
                              placeholder="Reason..."
                              value={partnerRejectReason[dp.id] ?? ''}
                              onChange={(e) =>
                                setPartnerRejectReason((p) => ({ ...p, [dp.id]: e.target.value }))
                              }
                              className="w-28 px-2 py-1 rounded border border-slate-200"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch(`/api/admin/delivery-partners/${dp.id}/review`, {
                                  method: 'POST',
                                  body: JSON.stringify({ decision: 'approved' }),
                                });
                                void loadAdmin();
                              }}
                              className="px-3 py-1 rounded bg-[#071B3A] text-white font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch(`/api/admin/delivery-partners/${dp.id}/review`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    decision: 'rejected',
                                    reason: partnerRejectReason[dp.id] || 'Document mismatch',
                                  }),
                                });
                                void loadAdmin();
                              }}
                              className="px-3 py-1 rounded border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await authFetch(`/api/admin/delivery-partners/${dp.id}/review`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'suspended' }),
                              });
                              void loadAdmin();
                            }}
                            className="px-3 py-1 rounded border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                          >
                            Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-[#071B3A] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#12D9FF]" />
              Live Active Delivery GPS Monitor ({data.activeLocations.length})
            </h3>
            {data.activeLocations.length === 0 ? (
              <p className="text-xs text-slate-500">
                No in-transit riders broadcasting live GPS right now.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs tabular-nums">
                {data.activeLocations.slice(0, 9).map((loc) => (
                  <div key={loc.id} className="p-3 rounded-lg border border-slate-200 bg-[#F5F7FA]">
                    <div className="flex justify-between font-bold text-[#071B3A]">
                      <span>Order #{loc.orderId}</span>
                      <span>Rider #{loc.deliveryPartnerId}</span>
                    </div>
                    <p className="text-slate-600 mt-1">
                      {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)} · {loc.speedKmh} km/h
                    </p>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-[#071B3A] font-semibold underline"
                    >
                      Open in Maps
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: GROWTH, ZONES, BANNERS, CATEGORIES & SUPPORT */}
      {tab === 'growth' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#071B3A]">Promo Coupons</h2>
            {data.coupons.map((c) => (
              <div
                key={c.id}
                className="flex justify-between items-center text-xs border-b border-slate-100 pb-2"
              >
                <div>
                  <strong className="font-mono text-[#071B3A]">{c.code}</strong> — {c.title}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await authFetch(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
                    void loadAdmin();
                  }}
                  className="text-rose-600 font-semibold cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await authFetch('/api/admin/coupons', {
                  method: 'POST',
                  body: JSON.stringify({
                    ...newCoupon,
                    discountValue: Number(newCoupon.discountValue),
                    minOrderInr: Number(newCoupon.minOrderInr),
                  }),
                });
                setNewCoupon({
                  code: '',
                  title: '',
                  discountType: 'flat',
                  discountValue: '50',
                  minOrderInr: '199',
                });
                void loadAdmin();
              }}
              className="grid grid-cols-2 gap-2 pt-2"
            >
              <input
                type="text"
                placeholder="CODE"
                value={newCoupon.code}
                onChange={(e) =>
                  setNewCoupon((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                }
                className="px-3 py-2 rounded border border-slate-200 text-xs"
              />
              <input
                type="text"
                placeholder="Title"
                value={newCoupon.title}
                onChange={(e) => setNewCoupon((p) => ({ ...p, title: e.target.value }))}
                className="px-3 py-2 rounded border border-slate-200 text-xs"
              />
              <input
                type="number"
                placeholder="Discount Value"
                value={newCoupon.discountValue}
                onChange={(e) => setNewCoupon((p) => ({ ...p, discountValue: e.target.value }))}
                className="px-3 py-2 rounded border border-slate-200 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Add Coupon
              </button>
            </form>

            {isFounder && (
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#071B3A]">
                  Promotional Banners ({data.banners.length})
                </h3>
                {data.banners.map((b) => (
                  <div key={b.id} className="flex justify-between items-center text-xs">
                    <span>
                      <strong>{b.title}</strong> — {b.subtitle}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/banners/${b.id}`, { method: 'DELETE' });
                        void loadAdmin();
                      }}
                      className="text-rose-600 font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await authFetch('/api/admin/banners', {
                      method: 'POST',
                      body: JSON.stringify(newBanner),
                    });
                    setNewBanner({
                      title: '',
                      subtitle: '',
                      ctaText: 'Order Now',
                      ctaLink: '/restaurants',
                    });
                    void loadAdmin();
                  }}
                  className="grid grid-cols-2 gap-2"
                >
                  <input
                    type="text"
                    placeholder="Banner Title *"
                    value={newBanner.title}
                    onChange={(e) => setNewBanner((p) => ({ ...p, title: e.target.value }))}
                    className="px-3 py-2 rounded border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Subtitle"
                    value={newBanner.subtitle}
                    onChange={(e) => setNewBanner((p) => ({ ...p, subtitle: e.target.value }))}
                    className="px-3 py-2 rounded border border-slate-200 text-xs"
                  />
                  <button
                    type="submit"
                    className="col-span-2 px-4 py-2 rounded bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                  >
                    Publish Banner
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#071B3A]">
              Delivery Zones, Categories &amp; Support
            </h2>
            <div className="space-y-2 text-xs">
              {data.zones.map((z) => (
                <div key={z.id} className="p-2.5 rounded bg-[#F5F7FA] flex justify-between">
                  <strong>{z.name}</strong>
                  <span className="tabular-nums">
                    {z.radiusKm} km · Base ₹{z.baseDeliveryFeeInr}
                  </span>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await authFetch('/api/admin/zones', {
                  method: 'POST',
                  body: JSON.stringify({
                    ...newZone,
                    baseDeliveryFeeInr: Number(newZone.baseDeliveryFeeInr),
                  }),
                });
                setNewZone({
                  name: '',
                  city: 'Himatnagar',
                  district: 'Sabarkantha',
                  baseDeliveryFeeInr: '25',
                });
                void loadAdmin();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                placeholder="New Zone Name"
                value={newZone.name}
                onChange={(e) => setNewZone((p) => ({ ...p, name: e.target.value }))}
                className="flex-1 px-3 py-2 rounded border border-slate-200 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Add Zone
              </button>
            </form>

            {isFounder && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCatName.trim()) return;
                    await authFetch('/api/admin/categories', {
                      method: 'POST',
                      body: JSON.stringify({ name: newCatName.trim() }),
                    });
                    setNewCatName('');
                    void loadAdmin();
                  }}
                  className="flex gap-1"
                >
                  <input
                    type="text"
                    placeholder="Add Category"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                  >
                    +Cat
                  </button>
                </form>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCuisineName.trim()) return;
                    await authFetch('/api/admin/cuisines', {
                      method: 'POST',
                      body: JSON.stringify({ name: newCuisineName.trim() }),
                    });
                    setNewCuisineName('');
                    void loadAdmin();
                  }}
                  className="flex gap-1"
                >
                  <input
                    type="text"
                    placeholder="Add Cuisine"
                    value={newCuisineName}
                    onChange={(e) => setNewCuisineName(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                  >
                    +Cuis
                  </button>
                </form>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-2 max-h-64 overflow-y-auto">
              {data.tickets.map((t) => (
                <div key={t.id} className="p-3 rounded border border-slate-200 text-xs space-y-1">
                  <strong>{t.subject}</strong> ({t.status})
                  <p className="text-slate-600">{t.message}</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ticketReply[t.id] ?? t.adminReply}
                      onChange={(e) =>
                        setTicketReply((p) => ({ ...p, [t.id]: e.target.value }))
                      }
                      placeholder="Reply to customer..."
                      className="flex-1 px-2.5 py-1.5 rounded border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/tickets/${t.id}/reply`, {
                          method: 'POST',
                          body: JSON.stringify({
                            adminReply: ticketReply[t.id] ?? '',
                            status: 'resolved',
                          }),
                        });
                        void loadAdmin();
                      }}
                      className="px-3 py-1.5 rounded bg-[#071B3A] text-white font-bold cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: USERS, PLATFORM SETTINGS & AUDIT LOGS */}
      {tab === 'governance' && (
        <div className="space-y-6">
          {isFounder && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await authFetch('/api/admin/settings', {
                  method: 'PATCH',
                  body: JSON.stringify(settingsForm),
                });
                setActionMsg('Global platform commission, GST, UPI & Rewards settings updated.');
                void loadAdmin();
              }}
              className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-4 items-end text-xs"
            >
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Platform Commission (%)
                </label>
                <input
                  type="number"
                  value={settingsForm['platform_commission_percent'] ?? '0'}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, platform_commission_percent: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded border border-slate-200"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">GST Tax (%)</label>
                <input
                  type="number"
                  value={settingsForm['gst_percent'] ?? '5'}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, gst_percent: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded border border-slate-200"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Support WhatsApp / Phone
                </label>
                <input
                  type="text"
                  value={settingsForm['support_whatsapp'] ?? '+91 98250 11223'}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, support_whatsapp: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded border border-slate-200"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Instant UPI Merchant ID
                </label>
                <input
                  type="text"
                  value={settingsForm['merchant_upi_id'] ?? 'taqvionfood@okaxis'}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, merchant_upi_id: e.target.value }))
                  }
                  placeholder="merchant@okaxis"
                  className="w-full px-3 py-2 rounded border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Coins Cashback (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={settingsForm['cashback_percent'] ?? '5'}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, cashback_percent: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded border border-slate-200"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Max Coin Redemption (%)
                </label>
                <input
                  type="number"
                  min={5}
                  max={50}
                  value={settingsForm['max_coin_redeem_percent'] ?? '20'}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, max_coin_redeem_percent: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded border border-slate-200"
                />
              </div>
              <button
                type="submit"
                className="sm:col-span-2 px-4 py-2.5 rounded-lg bg-[#071B3A] text-white font-bold cursor-pointer"
              >
                Save Global Settings
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#071B3A]">
                User Accounts &amp; Role Permissions
              </h2>
              <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                {data.users.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 rounded-lg border border-slate-100 flex items-center justify-between gap-2"
                  >
                    <div>
                      <strong className="text-[#071B3A]">
                        {u.fullName}{' '}
                        {u.isFounderVerified ? (
                          <span className="ml-1 font-mono text-[10px] text-emerald-700">
                            [FOUNDER]
                          </span>
                        ) : null}
                      </strong>
                      <p className="text-slate-500">{u.email}</p>
                    </div>
                    <select
                      aria-label={`Role for ${u.email}`}
                      value={u.role}
                      disabled={!isFounder || Boolean(u.isFounderVerified)}
                      onChange={async (e) => {
                        const res = await authFetch(`/api/admin/users/${u.id}/role`, {
                          method: 'POST',
                          body: JSON.stringify({ role: e.target.value }),
                        });
                        if (!res.ok) {
                          const err = (await res.json()) as { error?: string };
                          setActionMsg(err.error || 'Could not update role.');
                        }
                        void loadAdmin();
                      }}
                      className="px-2 py-1.5 rounded border border-slate-200 disabled:bg-slate-50"
                    >
                      <option value="customer">customer</option>
                      <option value="restaurant_owner">restaurant_owner</option>
                      <option value="restaurant_staff">restaurant_staff</option>
                      <option value="delivery_partner">delivery_partner</option>
                      <option value="admin">admin</option>
                      <option value="super_admin">super_admin</option>
                      <option value="founder">founder</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#071B3A]">
                Immutable Admin Audit Logs
              </h2>
              {!isFounder ? (
                <p className="text-xs text-slate-500">
                  Full security &amp; financial audit logs are restricted to the Founder role.
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                  {data.auditLogs.map((log) => (
                    <div key={log.id} className="p-2.5 rounded border border-slate-100">
                      <div className="flex justify-between font-semibold text-[#071B3A]">
                        <span>{log.action}</span>
                        <span className="text-slate-400 tabular-nums">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-slate-500">
                        {log.actorEmail} · {log.entityType} #{log.entityId}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
