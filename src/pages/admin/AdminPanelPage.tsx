import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';

interface AdminOverviewData {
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
    pendingSubscriptions: number;
    orderGrossVolumeInr: number;
  };
  users: Array<{ id: number; email: string; fullName: string; role: string; isActive: boolean }>;
  restaurants: Array<{
    id: number;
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
  refunds: Array<{ id: number; orderId: number; amountInr: number; reason: string; status: string }>;
  tickets: Array<{ id: number; subject: string; category: string; message: string; status: string; adminReply: string }>;
  payments: Array<{ id: number; orderId: number; amountInr: number; gateway: string; status: string; codReconciled: boolean }>;
  auditLogs: Array<{ id: number; actorEmail: string; action: string; entityType: string; entityId: string; createdAt: string }>;
  settings: Record<string, string>;
}

export const AdminPanelPage: React.FC = () => {
  const { dbUser, loginWithGoogle } = useAuth();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<
    'overview' | 'restaurants' | 'subscriptions' | 'orders' | 'delivery' | 'growth' | 'governance'
  >('overview');

  // Forms state
  const [newRest, setNewRest] = useState({ name: '', address: '', city: 'Himatnagar', cuisine: 'Gujarati', fssaiNumber: '' });
  const [newPlan, setNewPlan] = useState({ name: '', billingCycle: 'monthly', priceInr: '1499', durationDays: '30', gracePeriodDays: '5' });
  const [newCoupon, setNewCoupon] = useState({ code: '', title: '', discountType: 'flat', discountValue: '50', minOrderInr: '199' });
  const [newZone, setNewZone] = useState({ name: '', city: 'Himatnagar', district: 'Sabarkantha', baseDeliveryFeeInr: '25' });
  const [ticketReply, setTicketReply] = useState<Record<number, string>>({});
  const [assignPartnerSelect, setAssignPartnerSelect] = useState<Record<number, string>>({});

  const loadAdmin = useCallback(async () => {
    if (!dbUser) {
      setLoading(false);
      return;
    }
    try {
      const res = await authFetch('/api/admin/overview');
      const json = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setError(json.error || 'Founder or Admin authorization required.');
        setData(null);
      } else {
        setError('');
        setData(json);
      }
    } catch {
      setError('Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [dbUser]);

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
          TAQVION Super Admin Console
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Restricted to authorized platform founders and administrators.
        </p>
        <button
          type="button"
          onClick={loginWithGoogle}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In with Google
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

  const { kpis } = data;
  const restNameMap = new Map(data.restaurants.map((r) => [r.id, r.name]));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-[#071B3A] text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#12D9FF]">
            Platform Governance · Role: {dbUser.role.toUpperCase()}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">TAQVION FOOD Super Admin Console</h1>
        </div>
        <div className="flex items-center gap-2">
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

      {/* Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Overview & Analytics' },
          { id: 'restaurants', label: `Restaurants (${data.restaurants.length})` },
          { id: 'subscriptions', label: `Subscriptions (${data.subscriptions.length})` },
          { id: 'orders', label: `Orders & Refunds (${data.orders.length})` },
          { id: 'delivery', label: `Delivery Fleet (${data.deliveryPartners.length})` },
          { id: 'growth', label: 'Coupons, Zones & Support' },
          { id: 'governance', label: 'Users & Audit Logs' },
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
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 tabular-nums">
            {[
              { label: 'Customers', value: kpis.totalCustomers },
              { label: 'Active Kitchens', value: `${kpis.activeRestaurants}/${kpis.totalRestaurants}` },
              { label: 'Pending Approvals', value: kpis.pendingApplications },
              { label: 'Total Orders', value: kpis.totalOrders },
              { label: 'Active Riders', value: `${kpis.activePartners}/${kpis.totalPartners}` },
              { label: 'Subscription Rev', value: `₹${kpis.subscriptionRevenueInr}` },
              { label: 'Order GMV', value: `₹${kpis.orderGrossVolumeInr}` },
              { label: "Today's Orders", value: kpis.todayOrders },
              { label: 'Delivered', value: kpis.completedOrders },
              { label: 'Cancelled', value: kpis.cancelledOrders },
              { label: 'Overdue Subs', value: kpis.pendingSubscriptions },
              { label: 'Default Commission', value: `${data.settings['platform_commission_percent'] ?? '0'}%` },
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
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/applications/${app.id}/review`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'approved' }),
                          });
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
                              rejectionReason: 'FSSAI or KYC mismatch',
                            }),
                          });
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
              Manage Restaurants &amp; Delivery Modes
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Restaurant</th>
                    <th className="py-2 pr-4">City</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Delivery Mode</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.restaurants.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4 font-bold text-[#071B3A]">{r.name}</td>
                      <td className="py-3 pr-4">{r.city}</td>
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
                await authFetch('/api/admin/restaurants', {
                  method: 'POST',
                  body: JSON.stringify(newRest),
                });
                setNewRest({ name: '', address: '', city: 'Himatnagar', cuisine: 'Gujarati', fssaiNumber: '' });
                void loadAdmin();
              }}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-5 gap-2"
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
                  await authFetch('/api/admin/subscriptions/check-expiries', { method: 'POST' });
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
                    <th className="py-2">Verify Payment</th>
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
                      <td className="py-3 pr-4">{new Date(s.expiryDate).toLocaleDateString()}</td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/subscriptions/${s.id}/verify-payment`, {
                              method: 'POST',
                              body: JSON.stringify({ paymentMethod: 'upi' }),
                            });
                            void loadAdmin();
                          }}
                          className="px-3 py-1.5 rounded bg-[#12D9FF] text-[#071B3A] font-bold cursor-pointer"
                        >
                          Mark Paid &amp; Renew
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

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
              setNewPlan({ name: '', billingCycle: 'monthly', priceInr: '1499', durationDays: '30', gracePeriodDays: '5' });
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
                <div key={rf.id} className="p-3 rounded-lg border border-slate-200 text-xs flex justify-between gap-2">
                  <div>
                    <strong className="text-[#071B3A]">Order #{rf.orderId} · ₹{rf.amountInr}</strong>
                    <p className="text-slate-600">{rf.reason}</p>
                    <p className="uppercase font-mono text-slate-500">{rf.status}</p>
                  </div>
                  {rf.status === 'requested' && (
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
                  <div key={p.id} className="p-3 rounded-lg border border-slate-200 text-xs flex justify-between items-center">
                    <div>
                      <strong>Order #{p.orderId} · ₹{p.amountInr}</strong>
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

      {/* TAB 5: DELIVERY PARTNERS */}
      {tab === 'delivery' && (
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
                    <td className="py-3 flex gap-2">
                      {!dp.isApproved ? (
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
      )}

      {/* TAB 6: GROWTH, ZONES & SUPPORT */}
      {tab === 'growth' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#071B3A]">Promo Coupons</h2>
            {data.coupons.map((c) => (
              <div key={c.id} className="flex justify-between items-center text-xs border-b border-slate-100 pb-2">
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
                setNewCoupon({ code: '', title: '', discountType: 'flat', discountValue: '50', minOrderInr: '199' });
                void loadAdmin();
              }}
              className="grid grid-cols-2 gap-2 pt-2"
            >
              <input
                type="text"
                placeholder="CODE"
                value={newCoupon.code}
                onChange={(e) => setNewCoupon((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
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
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#071B3A]">
              Sabarkantha Delivery Zones &amp; Support Tickets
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
                setNewZone({ name: '', city: 'Himatnagar', district: 'Sabarkantha', baseDeliveryFeeInr: '25' });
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

            <div className="pt-3 border-t border-slate-100 space-y-2">
              {data.tickets.map((t) => (
                <div key={t.id} className="p-3 rounded border border-slate-200 text-xs space-y-1">
                  <strong>{t.subject}</strong> ({t.status})
                  <p className="text-slate-600">{t.message}</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ticketReply[t.id] ?? t.adminReply}
                      onChange={(e) => setTicketReply((p) => ({ ...p, [t.id]: e.target.value }))}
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

      {/* TAB 7: USERS & AUDIT LOGS */}
      {tab === 'governance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[#071B3A]">
              User Accounts &amp; Role Permissions
            </h2>
            <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
              {data.users.map((u) => (
                <div key={u.id} className="p-3 rounded-lg border border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <strong className="text-[#071B3A]">{u.fullName}</strong>
                    <p className="text-slate-500">{u.email}</p>
                  </div>
                  <select
                    aria-label={`Role for ${u.email}`}
                    value={u.role}
                    disabled={dbUser.role !== 'super_admin'}
                    onChange={async (e) => {
                      await authFetch(`/api/admin/users/${u.id}/role`, {
                        method: 'POST',
                        body: JSON.stringify({ role: e.target.value }),
                      });
                      void loadAdmin();
                    }}
                    className="px-2 py-1.5 rounded border border-slate-200"
                  >
                    <option value="customer">customer</option>
                    <option value="restaurant_owner">restaurant_owner</option>
                    <option value="restaurant_staff">restaurant_staff</option>
                    <option value="delivery_partner">delivery_partner</option>
                    <option value="admin">admin</option>
                    <option value="super_admin">super_admin</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[#071B3A]">
              Immutable Admin Audit Logs
            </h2>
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
          </div>
        </div>
      )}
    </div>
  );
};
