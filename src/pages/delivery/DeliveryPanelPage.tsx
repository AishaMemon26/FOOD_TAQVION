import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Bike,
  CheckCircle2,
  Headphones,
  LocateFixed,
  Navigation,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { playOrderChime, requestBrowserAlertPermission } from '../../lib/liveAlerts.ts';
import type { OrderRecord } from '../../types/taqvion.ts';

interface DeliveryOverviewPayload {
  partner: {
    id: number;
    fullName: string;
    mobile: string;
    vehicleType: string;
    vehicleNumber: string;
    zoneName: string;
    isOnline: boolean;
    isApproved: boolean;
    approvalStatus: string;
    totalDeliveries: number;
    rating: number;
  };
  switchablePartners: Array<{ id: number; fullName: string }>;
  availableOrders: OrderRecord[];
  activeOrders: OrderRecord[];
  historyOrders: OrderRecord[];
  earnings: Array<{
    id: number;
    orderId: number;
    basePayInr: number;
    distanceBonusInr: number;
    incentiveInr: number;
    totalInr: number;
    payoutStatus: string;
    createdAt: string;
  }>;
  kpis: {
    todayEarningsInr: number;
    totalEarningsInr: number;
    completedCount: number;
    activeCount: number;
  };
}

export const DeliveryPanelPage: React.FC = () => {
  const { dbUser, lastRealtimeEvent, openAuthModal } = useAuth();
  const [selectedPartnerId, setSelectedPartnerId] = useState<number | undefined>(undefined);
  const [data, setData] = useState<DeliveryOverviewPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'available' | 'active' | 'earnings'>('available');
  const [otpInput, setOtpInput] = useState<Record<number, string>>({});
  const [actionMsg, setActionMsg] = useState('');
  const [autoGps, setAutoGps] = useState(true);
  const lastSentAtRef = useRef<number>(0);

  const loadData = useCallback(async () => {
    if (!dbUser) {
      setLoading(false);
      return;
    }
    try {
      const qs = selectedPartnerId ? `?partnerId=${selectedPartnerId}` : '';
      const res = await authFetch(`/api/delivery-portal/overview${qs}`);
      const json = (await res.json()) as DeliveryOverviewPayload & { error?: string };
      if (!res.ok) {
        setError(json.error || 'Restricted to approved delivery partners.');
        setData(null);
      } else {
        setError('');
        setData(json);
        if (json.activeOrders.length > 0 && tab === 'available') {
          setTab('active');
        }
      }
    } catch {
      setError('Failed to load delivery workspace.');
    } finally {
      setLoading(false);
    }
  }, [dbUser, selectedPartnerId, tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (
      lastRealtimeEvent &&
      (lastRealtimeEvent.type === 'order:updated' || lastRealtimeEvent.type === 'partner:assigned')
    ) {
      void loadData();
    }
  }, [lastRealtimeEvent, loadData]);

  // Automatic GPS tracking strictly during an active delivery while online
  const activeOrderId = data?.activeOrders[0]?.id;
  const partnerId = data?.partner.id;
  const partnerOnline = Boolean(data?.partner.isOnline && data?.partner.isApproved);

  useEffect(() => {
    if (!autoGps || !partnerOnline || !activeOrderId || !partnerId) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentAtRef.current < 8000) return;
        lastSentAtRef.current = now;
        void authFetch('/api/delivery-portal/location', {
          method: 'POST',
          body: JSON.stringify({
            partnerId,
            orderId: activeOrderId,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            speedKmh: pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 24,
          }),
        });
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [autoGps, partnerOnline, activeOrderId, partnerId]);

  const handleToggleOnline = async () => {
    if (!data) return;
    setActionMsg('');
    const res = await authFetch('/api/delivery-portal/toggle-online', {
      method: 'POST',
      body: JSON.stringify({ partnerId: data.partner.id, isOnline: !data.partner.isOnline }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionMsg(json.error || 'Could not update availability.');
    }
    void loadData();
  };

  const handleClaimOrder = async (orderId: number) => {
    if (!data) return;
    setActionMsg('');
    const res = await authFetch(`/api/delivery-portal/orders/${orderId}/claim`, {
      method: 'POST',
      body: JSON.stringify({ partnerId: data.partner.id }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionMsg(body.error || 'Order already claimed.');
    } else {
      setActionMsg('Delivery claimed. Head to restaurant pickup! Live GPS active.');
      setTab('active');
    }
    void loadData();
  };

  const handleRejectOrder = async (orderId: number) => {
    if (!data) return;
    setActionMsg('');
    const res = await authFetch(`/api/delivery-portal/orders/${orderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ partnerId: data.partner.id, reason: 'Declined by delivery partner' }),
    });
    if (res.ok) {
      setActionMsg('Delivery request declined and returned to pool.');
    }
    void loadData();
  };

  const handleStatusUpdate = async (orderId: number, nextStatus: string) => {
    if (!data) return;
    setActionMsg('');
    const res = await authFetch(`/api/delivery-portal/orders/${orderId}/status`, {
      method: 'POST',
      body: JSON.stringify({
        partnerId: data.partner.id,
        nextStatus,
        otp: otpInput[orderId] ?? '',
      }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionMsg(body.error || 'Status update failed.');
      return;
    }
    setActionMsg(
      nextStatus === 'delivered'
        ? 'Delivery completed, earnings credited, and live GPS stopped automatically.'
        : `Order marked ${nextStatus.replaceAll('_', ' ')}.`,
    );
    void loadData();
  };

  const handleSendGps = (orderId: number) => {
    if (!data) return;
    if (!navigator.geolocation) {
      setActionMsg('Geolocation unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await authFetch('/api/delivery-portal/location', {
          method: 'POST',
          body: JSON.stringify({
            partnerId: data.partner.id,
            orderId,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          }),
        });
        if (res.ok) {
          setActionMsg('Live GPS coordinates broadcast to customer & admin.');
        } else {
          const err = (await res.json()) as { error?: string };
          setActionMsg(err.error || 'GPS broadcast blocked.');
        }
      },
      () => setActionMsg('Location permission denied.'),
    );
  };

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">Delivery Partner App</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your approved delivery partner account to go online and manage deliveries.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In to Delivery App
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-10">
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center bg-white rounded-xl border border-slate-200 my-8">
        <Bike className="w-8 h-8 text-[#071B3A] mx-auto" />
        <h1 className="mt-3 font-display text-xl font-bold text-[#071B3A]">
          Delivery Partner Portal
        </h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          to="/register/delivery"
          className="mt-5 inline-block px-5 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
        >
          Apply as Delivery Partner
        </Link>
      </div>
    );
  }

  const { partner, kpis, availableOrders, activeOrders, historyOrders, earnings } = data;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Rider Header */}
      <div className="bg-[#071B3A] text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#12D9FF] font-semibold">
            {partner.zoneName} · {partner.vehicleType} ({partner.vehicleNumber}) ·{' '}
            {partner.isApproved ? 'Verified Rider' : `Status: ${partner.approvalStatus}`}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">{partner.fullName}</h1>
          <p className="text-xs text-white/75">
            Rating {partner.rating.toFixed(1)} · {partner.totalDeliveries} completed deliveries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {data.switchablePartners.length > 0 && (
            <select
              aria-label="Switch rider"
              value={partner.id}
              onChange={(e) => setSelectedPartnerId(Number(e.target.value))}
              className="px-3 py-2.5 rounded-lg bg-white/10 border border-white/20 text-xs text-white"
            >
              {data.switchablePartners.map((sp) => (
                <option key={sp.id} value={sp.id} className="text-[#071B3A]">
                  {sp.fullName}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!partner.isApproved}
            onClick={handleToggleOnline}
            className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50 ${
              partner.isOnline ? 'bg-[#12D9FF] text-[#071B3A]' : 'bg-white/15 text-white'
            }`}
          >
            {partner.isOnline ? 'Online · Ready for Orders' : 'Offline · Tap to Go Online'}
          </button>
          <button
            type="button"
            onClick={async () => {
              const res = await requestBrowserAlertPermission();
              playOrderChime();
              setActionMsg(
                res === 'granted'
                  ? 'Rider chime & desktop alerts active for new pickup requests.'
                  : 'Rider audio chime enabled while console is open.',
              );
            }}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <Bell className="w-4 h-4 text-[#12D9FF]" />
            Alerts
          </button>
          <button
            type="button"
            onClick={loadData}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!partner.isApproved && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          Your delivery partner application is currently {partner.approvalStatus}. Admin approval is
          required before going online or claiming pickups.
        </div>
      )}

      {/* GPS Privacy Notice & Auto-Sharing Status */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-[#071B3A] font-medium">
          <LocateFixed className="w-4 h-4 text-[#12D9FF]" />
          {partnerOnline && activeOrders.length > 0 && autoGps ? (
            <span>
              Live GPS auto-sharing active for current order (stops automatically upon delivery/cancel).
            </span>
          ) : (
            <span className="text-slate-600">
              GPS tracking is idle. Location broadcasts only while fulfilling an active delivery.
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5 font-semibold text-[#071B3A] cursor-pointer">
            <input
              type="checkbox"
              checked={autoGps}
              onChange={(e) => setAutoGps(e.target.checked)}
            />
            Auto-GPS during delivery
          </label>
          <Link
            to="/support"
            className="inline-flex items-center gap-1 font-semibold text-[#071B3A] underline"
          >
            <Headphones className="w-3.5 h-3.5" />
            Dispatch Support
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-xs text-slate-500">Today&apos;s Earnings</span>
          <span className="mt-1 font-display text-2xl font-bold text-[#071B3A] block">
            ₹{kpis.todayEarningsInr}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-xs text-slate-500">Total Earnings</span>
          <span className="mt-1 font-display text-2xl font-bold text-[#071B3A] block">
            ₹{kpis.totalEarningsInr}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-xs text-slate-500">Active Deliveries</span>
          <span className="mt-1 font-display text-2xl font-bold text-[#071B3A] block">
            {kpis.activeCount}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-xs text-slate-500">Available Pool</span>
          <span className="mt-1 font-display text-2xl font-bold text-[#071B3A] block">
            {availableOrders.length}
          </span>
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-xl bg-white border border-[#12D9FF] px-4 py-3 text-sm font-semibold text-[#071B3A]">
          {actionMsg}
        </div>
      )}

      {/* Touch-Friendly Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { id: 'available', label: `Available (${availableOrders.length})` },
          { id: 'active', label: `Active (${activeOrders.length})` },
          { id: 'earnings', label: 'Earnings & History' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${
              tab === t.id
                ? 'bg-[#071B3A] text-white'
                : 'bg-white text-[#152238] border border-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: AVAILABLE POOL */}
      {tab === 'available' && (
        <div className="space-y-4">
          {!partnerOnline ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Tap &ldquo;Offline · Tap to Go Online&rdquo; above to view available delivery requests.
            </div>
          ) : availableOrders.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No unclaimed deliveries right now. Stay online to receive new pickups.
            </div>
          ) : (
            availableOrders.map((ord) => (
              <div
                key={ord.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-500 tabular-nums">
                    {ord.orderNumber} · {ord.status.replaceAll('_', ' ')} · Est. Payout ₹50
                    {ord.scheduledFor && ord.scheduledFor !== 'ASAP' ? ` · Slot: ${ord.scheduledFor}` : ''}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#071B3A]">
                    Pickup: {ord.restaurantName}
                  </h2>
                  <p className="text-xs text-slate-600">{ord.restaurantAddress}</p>
                  <p className="text-xs font-semibold text-[#071B3A]">
                    Drop: {ord.deliveryAddressText}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRejectOrder(ord.id)}
                    className="min-h-[48px] inline-flex items-center justify-center gap-1 px-4 py-3 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClaimOrder(ord.id)}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#12D9FF] text-[#071B3A] text-sm font-extrabold cursor-pointer"
                  >
                    Accept Delivery
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: ACTIVE DELIVERY */}
      {tab === 'active' && (
        <div className="space-y-4">
          {activeOrders.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No active delivery assigned. Claim an available order to begin.
            </div>
          ) : (
            activeOrders.map((ord) => (
              <div key={ord.id} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500">{ord.orderNumber}</p>
                    <h2 className="font-display text-xl font-bold text-[#071B3A]">
                      {ord.restaurantName} → Customer
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">
                      Pickup: {ord.restaurantAddress}
                    </p>
                    <p className="text-sm font-semibold text-[#071B3A] mt-1">
                      Drop: {ord.deliveryAddressText}
                      {ord.scheduledFor && ord.scheduledFor !== 'ASAP' ? ` · Slot: ${ord.scheduledFor}` : ''}
                    </p>
                    {ord.paymentMethod === 'cod' && (
                      <p className="mt-1 text-sm font-bold text-amber-800 tabular-nums">
                        Collect Cash on Delivery: ₹{ord.grandTotalInr}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {ord.restaurantPhone && (
                      <a
                        href={`tel:${ord.restaurantPhone}`}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#071B3A]"
                      >
                        <Phone className="w-4 h-4" />
                        Restaurant
                      </a>
                    )}
                    <a
                      href={`tel:${ord.contactPhone}`}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#071B3A]"
                    >
                      <Phone className="w-4 h-4" />
                      Customer
                    </a>
                    {ord.restaurantLat && ord.restaurantLng && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${ord.restaurantLat},${ord.restaurantLng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#071B3A]"
                      >
                        <Navigation className="w-4 h-4" />
                        Map to Kitchen
                      </a>
                    )}
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${ord.deliveryLat},${ord.deliveryLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#071B3A] text-white text-xs font-bold"
                    >
                      <Navigation className="w-4 h-4 text-[#12D9FF]" />
                      Map to Customer
                    </a>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleSendGps(ord.id)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5F7FA] border border-slate-200 text-xs font-bold text-[#071B3A] cursor-pointer"
                  >
                    <LocateFixed className="w-4 h-4" />
                    Send GPS Ping Now
                  </button>

                  {ord.status === 'delivery_partner_assigned' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRejectOrder(ord.id)}
                        className="min-h-[48px] px-4 py-3 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer"
                      >
                        Release Assignment
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'picked_up')}
                        className="min-h-[48px] flex-1 px-5 py-3 rounded-xl bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
                      >
                        Confirm Food Pickup
                      </button>
                    </>
                  )}

                  {ord.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => handleStatusUpdate(ord.id, 'on_the_way')}
                      className="min-h-[48px] flex-1 px-5 py-3 rounded-xl bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
                    >
                      Mark On the Way
                    </button>
                  )}

                  {['picked_up', 'on_the_way'].includes(ord.status) && (
                    <div className="w-full sm:w-auto flex-1 flex gap-2">
                      <input
                        type="text"
                        maxLength={4}
                        value={otpInput[ord.id] ?? ''}
                        onChange={(e) =>
                          setOtpInput((p) => ({ ...p, [ord.id]: e.target.value }))
                        }
                        placeholder="Customer 4-digit OTP"
                        className="min-h-[48px] flex-1 px-4 py-2 rounded-xl border border-slate-300 text-sm font-mono font-bold text-center"
                      />
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'delivered')}
                        className="min-h-[48px] inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-[#12D9FF] text-[#071B3A] text-sm font-extrabold cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Verify OTP &amp; Deliver
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: EARNINGS & HISTORY */}
      {tab === 'earnings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#071B3A]">Earnings Ledger</h2>
            {earnings.length === 0 ? (
              <p className="text-sm text-slate-500">Complete deliveries to see payouts.</p>
            ) : (
              earnings.map((e) => (
                <div
                  key={e.id}
                  className="p-3 rounded-lg border border-slate-100 flex justify-between text-xs tabular-nums"
                >
                  <div>
                    <strong className="text-[#071B3A]">Order #{e.orderId}</strong>
                    <p className="text-slate-500">
                      Base ₹{e.basePayInr} + Dist ₹{e.distanceBonusInr} + Bonus ₹{e.incentiveInr}
                    </p>
                  </div>
                  <div className="text-right">
                    <strong className="text-[#071B3A]">₹{e.totalInr}</strong>
                    <p className="text-slate-500 uppercase">{e.payoutStatus}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#071B3A]">Delivery History</h2>
            {historyOrders.length === 0 ? (
              <p className="text-sm text-slate-500">No completed deliveries yet.</p>
            ) : (
              historyOrders.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-lg border border-slate-100 flex justify-between text-xs tabular-nums"
                >
                  <div>
                    <strong className="text-[#071B3A]">{h.orderNumber}</strong>
                    <p className="text-slate-500">{h.restaurantName}</p>
                  </div>
                  <span className="font-semibold uppercase text-[#071B3A]">
                    {h.status.replaceAll('_', ' ')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
