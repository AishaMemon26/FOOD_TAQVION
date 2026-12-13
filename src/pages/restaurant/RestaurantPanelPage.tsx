import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Check,
  Download,
  Edit3,
  Flag,
  ImagePlus,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { playOrderChime, requestBrowserAlertPermission } from '../../lib/liveAlerts.ts';
import { compressGalleryImage, formatDataUrlSizeKb } from '../../lib/imageUpload.ts';
import { SafeFoodImage } from '../../components/SafeFoodImage.tsx';
import type { MenuAddon, MenuItem, MenuVariant, OrderRecord, Restaurant } from '../../types/taqvion.ts';

interface RestaurantOverviewPayload {
  restaurant: Restaurant;
  switchableRestaurants: Array<{ id: number; name: string }>;
  kpis: {
    todayOrders: number;
    pendingOrders: number;
    preparingOrders: number;
    readyOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    todaySalesInr: number;
    weeklySalesInr?: number;
    monthlySalesInr?: number;
    totalSalesInr: number;
    codRevenueInr?: number;
    onlineRevenueInr?: number;
    refundsTotalInr?: number;
    avgOrderValueInr: number;
    rating: number;
  };
  menuItems: MenuItem[];
  orders: Array<
    OrderRecord & {
      deliveryPartner: { fullName: string; mobile: string; vehicleNumber: string } | null;
    }
  >;
  reviews: Array<{
    id: number;
    rating: number;
    comment: string;
    restaurantReply: string;
    isFlagged?: boolean;
    flagReason?: string;
    createdAt: string;
  }>;
  subscription: {
    id: number;
    status: string;
    paymentStatus: string;
    startDate: string;
    expiryDate: string;
    graceEndDate?: string;
    amountInr: number;
  } | null;
  subscriptionPayments: Array<{
    id: number;
    amountInr: number;
    paymentMethod: string;
    paymentStatus: string;
    receiptNumber: string;
    createdAt: string;
  }>;
}

function parseVariantsText(jsonStr: string): string {
  try {
    const arr = JSON.parse(jsonStr || '[]') as MenuVariant[];
    if (!Array.isArray(arr)) return '';
    return arr.map((v) => `${v.name}:${v.deltaInr}`).join(', ');
  } catch {
    return '';
  }
}

function encodeVariantsText(raw: string): MenuVariant[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const [name, delta] = pair.split(':');
      return { name: (name || 'Regular').trim(), deltaInr: Number(delta || 0) };
    });
}

function parseAddonsText(jsonStr: string): string {
  try {
    const arr = JSON.parse(jsonStr || '[]') as MenuAddon[];
    if (!Array.isArray(arr)) return '';
    return arr.map((a) => `${a.name}:${a.priceInr}`).join(', ');
  } catch {
    return '';
  }
}

function encodeAddonsText(raw: string): MenuAddon[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const [name, price] = pair.split(':');
      return { name: (name || 'Extra').trim(), priceInr: Number(price || 0) };
    });
}

export const RestaurantPanelPage: React.FC = () => {
  const { dbUser, lastRealtimeEvent, openAuthModal } = useAuth();
  const [selectedRestId, setSelectedRestId] = useState<number | undefined>(undefined);
  const [data, setData] = useState<RestaurantOverviewPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'orders' | 'menu' | 'settings' | 'subscription' | 'reviews'>('orders');
  const [actionMsg, setActionMsg] = useState('');

  // Order prep & reject inputs
  const [prepInputs, setPrepInputs] = useState<Record<number, string>>({});
  const [rejectInputs, setRejectInputs] = useState<Record<number, string>>({});

  // Menu form & edit modal state
  const [newDish, setNewDish] = useState({
    name: '',
    categoryName: 'Main Course',
    description: '',
    priceInr: '',
    discountPriceInr: '',
    imageUrl: '',
    isVeg: true,
    isPopular: false,
    prepMinutes: '20',
    variantsText: '',
    addonsText: '',
  });
  const [editingDish, setEditingDish] = useState<{
    id: number;
    name: string;
    categoryName: string;
    description: string;
    priceInr: string;
    discountPriceInr: string;
    imageUrl: string;
    isVeg: boolean;
    isPopular: boolean;
    prepMinutes: string;
    variantsText: string;
    addonsText: string;
  } | null>(null);
  const [dishImageStatus, setDishImageStatus] = useState('');
  const [replyText, setReplyText] = useState<Record<number, string>>({});

  const handleDishGalleryPick = async (file: File | undefined, target: 'new' | 'edit') => {
    if (!file) return;
    setDishImageStatus('');
    try {
      const { dataUrl, approxKb } = await compressGalleryImage(file, {
        maxDimension: 960,
        quality: 0.82,
      });
      if (target === 'new') {
        setNewDish((p) => ({ ...p, imageUrl: dataUrl }));
      } else {
        setEditingDish((p) => (p ? { ...p, imageUrl: dataUrl } : p));
      }
      setDishImageStatus(`Photo loaded from gallery (${approxKb} KB).`);
    } catch (err) {
      setDishImageStatus(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const loadOverview = useCallback(async () => {
    if (!dbUser) {
      setLoading(false);
      return;
    }
    try {
      const qs = selectedRestId ? `?restaurantId=${selectedRestId}` : '';
      const res = await authFetch(`/api/restaurant-portal/overview${qs}`);
      const json = (await res.json()) as RestaurantOverviewPayload & { error?: string };
      if (!res.ok) {
        setError(json.error || 'Access denied.');
        setData(null);
      } else {
        setError('');
        setData(json);
      }
    } catch {
      setError('Failed to load restaurant workspace.');
    } finally {
      setLoading(false);
    }
  }, [dbUser, selectedRestId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (
      lastRealtimeEvent &&
      (lastRealtimeEvent.type === 'order:created' || lastRealtimeEvent.type === 'order:updated')
    ) {
      void loadOverview();
    }
  }, [lastRealtimeEvent, loadOverview]);

  const handleTransition = async (orderId: number, nextStatus: string) => {
    if (!data) return;
    setActionMsg('');
    const prepVal = prepInputs[orderId] ? Number(prepInputs[orderId]) : undefined;
    const reasonVal = nextStatus === 'cancelled' ? rejectInputs[orderId]?.trim() : undefined;
    const res = await authFetch(`/api/restaurant-portal/orders/${orderId}/transition`, {
      method: 'POST',
      body: JSON.stringify({
        nextStatus,
        prepMinutes: prepVal,
        reason: reasonVal,
        restaurantId: data.restaurant.id,
      }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      setActionMsg(err.error || 'Order update failed.');
    } else {
      setActionMsg(`Order updated to ${nextStatus.replaceAll('_', ' ')}.`);
    }
    void loadOverview();
  };

  const handleToggleOpen = async () => {
    if (!data) return;
    await authFetch('/api/restaurant-portal/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        restaurantId: data.restaurant.id,
        isOpen: !data.restaurant.isOpen,
      }),
    });
    void loadOverview();
  };

  const handleAddMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !newDish.name.trim() || !newDish.priceInr) return;
    const res = await authFetch('/api/restaurant-portal/menu', {
      method: 'POST',
      body: JSON.stringify({
        restaurantId: data.restaurant.id,
        name: newDish.name.trim(),
        categoryName: newDish.categoryName.trim(),
        description: newDish.description.trim(),
        priceInr: Number(newDish.priceInr),
        discountPriceInr: newDish.discountPriceInr ? Number(newDish.discountPriceInr) : null,
        imageUrl: newDish.imageUrl.trim() || undefined,
        isVeg: newDish.isVeg,
        isPopular: newDish.isPopular,
        prepMinutes: Number(newDish.prepMinutes || 20),
        variants: encodeVariantsText(newDish.variantsText),
        addons: encodeAddonsText(newDish.addonsText),
      }),
    });
    if (res.ok) {
      setNewDish({
        name: '',
        categoryName: 'Main Course',
        description: '',
        priceInr: '',
        discountPriceInr: '',
        imageUrl: '',
        isVeg: true,
        isPopular: false,
        prepMinutes: '20',
        variantsText: '',
        addonsText: '',
      });
      setDishImageStatus('');
      setActionMsg('Dish published to menu.');
      void loadOverview();
    } else {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setActionMsg(err.error || 'Could not publish dish.');
    }
  };

  const handleSaveEditedDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingDish) return;
    const res = await authFetch(`/api/restaurant-portal/menu/${editingDish.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        restaurantId: data.restaurant.id,
        name: editingDish.name.trim(),
        categoryName: editingDish.categoryName.trim(),
        description: editingDish.description.trim(),
        priceInr: Number(editingDish.priceInr),
        discountPriceInr: editingDish.discountPriceInr ? Number(editingDish.discountPriceInr) : null,
        imageUrl: editingDish.imageUrl.trim(),
        isVeg: editingDish.isVeg,
        isPopular: editingDish.isPopular,
        prepMinutes: Number(editingDish.prepMinutes || 20),
        variants: encodeVariantsText(editingDish.variantsText),
        addons: encodeAddonsText(editingDish.addonsText),
      }),
    });
    if (res.ok) {
      setEditingDish(null);
      setActionMsg('Menu item updated.');
      void loadOverview();
    }
  };

  const handleToggleDishAvailability = async (item: MenuItem) => {
    if (!data) return;
    await authFetch(`/api/restaurant-portal/menu/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        restaurantId: data.restaurant.id,
        isSoldOut: !item.isSoldOut,
      }),
    });
    void loadOverview();
  };

  const handleDeleteDish = async (itemId: number) => {
    if (!data) return;
    await authFetch(`/api/restaurant-portal/menu/${itemId}?restaurantId=${data.restaurant.id}`, {
      method: 'DELETE',
    });
    void loadOverview();
  };

  const handleReplyReview = async (reviewId: number) => {
    if (!data || !replyText[reviewId]?.trim()) return;
    await authFetch(`/api/restaurant-portal/reviews/${reviewId}/reply`, {
      method: 'POST',
      body: JSON.stringify({
        restaurantId: data.restaurant.id,
        reply: replyText[reviewId].trim(),
      }),
    });
    void loadOverview();
  };

  const handleFlagReview = async (reviewId: number) => {
    if (!data) return;
    await authFetch(`/api/restaurant-portal/reviews/${reviewId}/flag`, {
      method: 'POST',
      body: JSON.stringify({
        restaurantId: data.restaurant.id,
        reason: 'Reported by kitchen owner for moderation review',
      }),
    });
    setActionMsg('Review reported to TAQVION moderation.');
    void loadOverview();
  };

  const handleDownloadCsvReport = async () => {
    if (!data) return;
    const res = await authFetch(
      `/api/restaurant-portal/financial-report?restaurantId=${data.restaurant.id}`,
    );
    if (!res.ok) return;
    const json = (await res.json()) as { csv: string };
    const blob = new Blob([json.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.restaurant.slug || 'kitchen'}-financial-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">Restaurant Owner Panel</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your approved restaurant owner account to manage live orders and menus.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In to Restaurant Console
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
      <div className="max-w-2xl mx-auto px-4 py-16 text-center bg-white rounded-xl border border-slate-200 my-8">
        <Store className="w-8 h-8 text-[#071B3A] mx-auto" />
        <h1 className="mt-3 font-display text-xl font-bold text-[#071B3A]">
          Restaurant Portal Restricted
        </h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          to="/register/restaurant"
          className="mt-5 inline-block px-5 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
        >
          Submit Restaurant Onboarding
        </Link>
      </div>
    );
  }

  const { restaurant, kpis, orders, menuItems, reviews, subscription, subscriptionPayments } = data;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="bg-[#071B3A] text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl overflow-hidden bg-white/10 border border-white/15 shrink-0">
            <SafeFoodImage
              src={restaurant.logoUrl || restaurant.coverImageUrl}
              alt={restaurant.name}
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <p className="text-xs text-[#12D9FF] font-semibold">
              Restaurant Kitchen Console · Delivery Mode: {restaurant.deliveryMode.toUpperCase()}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold">{restaurant.name}</h1>
            <p className="text-xs text-white/75">
              {restaurant.address} · FSSAI {restaurant.fssaiNumber || 'Pending'}{' '}
              {restaurant.gstNumber ? `· GST ${restaurant.gstNumber}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {data.switchableRestaurants.length > 0 && (
            <select
              aria-label="Switch restaurant"
              value={restaurant.id}
              onChange={(e) => setSelectedRestId(Number(e.target.value))}
              className="px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-xs text-white"
            >
              {data.switchableRestaurants.map((sr) => (
                <option key={sr.id} value={sr.id} className="text-[#071B3A]">
                  {sr.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setTab('settings')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/20 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#12D9FF]" />
            Restaurant Photos
          </button>
          <button
            type="button"
            onClick={handleToggleOpen}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              restaurant.isOpen
                ? 'bg-[#12D9FF] text-[#071B3A]'
                : 'bg-rose-600 text-white'
            }`}
          >
            {restaurant.isOpen ? 'Kitchen Open' : 'Kitchen Closed'}
          </button>
          <button
            type="button"
            onClick={async () => {
              const res = await requestBrowserAlertPermission();
              playOrderChime();
              setActionMsg(
                res === 'granted'
                  ? 'Desktop & kitchen chime alerts enabled for incoming orders.'
                  : 'Kitchen chime alert enabled while console is open.',
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-[#12D9FF]" />
            Alerts
          </button>
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync
          </button>
        </div>
      </div>

      {subscription && ['grace_period', 'expired'].includes(subscription.status) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          Subscription status: {subscription.status.toUpperCase()}.{' '}
          {subscription.status === 'expired'
            ? 'Customer ordering is paused until subscription renewal is verified by Founder.'
            : `Grace period active until ${subscription.graceEndDate ? new Date(subscription.graceEndDate).toLocaleDateString('en-IN') : 'soon'}.`}
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl bg-white border border-[#12D9FF] px-4 py-2.5 text-xs font-semibold text-[#071B3A]">
          {actionMsg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 tabular-nums">
        {[
          { label: "Today's Orders", value: kpis.todayOrders },
          { label: 'Pending Action', value: kpis.pendingOrders },
          { label: 'Preparing', value: kpis.preparingOrders },
          { label: 'Ready Pickup', value: kpis.readyOrders },
          { label: "Today's Sales", value: `₹${kpis.todaySalesInr}` },
          { label: 'Total Revenue', value: `₹${kpis.totalSalesInr}` },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-4">
            <span className="text-xs text-slate-500 block">{kpi.label}</span>
            <span className="mt-1 font-display text-xl font-bold text-[#071B3A] block">
              {kpi.value}
            </span>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'orders', label: `Live Orders (${orders.length})` },
          { id: 'menu', label: `Menu Items (${menuItems.length})` },
          { id: 'settings', label: 'Kitchen Profile & GPS' },
          { id: 'subscription', label: 'Financials & Subscription' },
          { id: 'reviews', label: `Reviews (${reviews.length})` },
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

      {/* TAB 1: LIVE ORDERS */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No orders received yet for {restaurant.name}.
            </div>
          ) : (
            orders.map((ord) => (
              <div
                key={ord.id}
                className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row justify-between gap-5"
              >
                <div className="space-y-2">
                  <p className="text-xs text-slate-500 tabular-nums">
                    <strong>{ord.orderNumber}</strong> · {new Date(ord.createdAt).toLocaleString()} ·{' '}
                    Status:{' '}
                    <strong className="text-[#071B3A]">{ord.status.replaceAll('_', ' ')}</strong>
                  </p>
                  <p className="text-sm font-bold text-[#071B3A] tabular-nums">
                    ₹{ord.grandTotalInr} · {ord.paymentMethod.toUpperCase()} (
                    {ord.paymentStatus.replaceAll('_', ' ')}) · Prep {ord.prepMinutes}m
                    {ord.scheduledFor && ord.scheduledFor !== 'ASAP' ? ` · Slot: ${ord.scheduledFor}` : ''}
                  </p>
                  <div className="text-xs text-slate-700 space-y-1">
                    {ord.items?.map((it) => (
                      <div key={it.id}>
                        {it.quantity} × <strong>{it.itemName}</strong>
                        {it.variantName ? ` (${it.variantName})` : ''}
                        {it.addonsText ? ` + ${it.addonsText}` : ''}
                        {it.specialNotes ? ` — Note: ${it.specialNotes}` : ''}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">
                    Deliver to: {ord.deliveryAddressText} · Phone: {ord.contactPhone}
                  </p>
                  {ord.specialInstructions && (
                    <p className="text-xs text-amber-800">
                      Customer Instructions: {ord.specialInstructions}
                    </p>
                  )}
                  {ord.deliveryPartner && (
                    <p className="text-xs text-[#071B3A] font-medium">
                      Assigned Rider: {ord.deliveryPartner.fullName} ({ord.deliveryPartner.vehicleNumber}) ·{' '}
                      {ord.deliveryPartner.mobile}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-stretch justify-center gap-2 shrink-0 min-w-[230px]">
                  {ord.status === 'order_placed' && (
                    <>
                      <div className="flex items-center gap-2 text-xs">
                        <label className="text-slate-500 shrink-0">Prep (mins)</label>
                        <input
                          type="number"
                          min={5}
                          max={120}
                          value={prepInputs[ord.id] ?? String(restaurant.avgPrepMinutes || 20)}
                          onChange={(e) =>
                            setPrepInputs((p) => ({ ...p, [ord.id]: e.target.value }))
                          }
                          className="w-20 px-2 py-1 rounded border border-slate-200 text-xs tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTransition(ord.id, 'restaurant_accepted')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                      >
                        <Check className="w-4 h-4 text-[#12D9FF]" />
                        Accept Order
                      </button>
                      <input
                        type="text"
                        placeholder="Reject reason (optional)"
                        value={rejectInputs[ord.id] ?? ''}
                        onChange={(e) =>
                          setRejectInputs((p) => ({ ...p, [ord.id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransition(ord.id, 'cancelled')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        Reject Order
                      </button>
                    </>
                  )}
                  {ord.status === 'restaurant_accepted' && (
                    <button
                      type="button"
                      onClick={() => handleTransition(ord.id, 'preparing')}
                      className="px-4 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                    >
                      Start Preparing
                    </button>
                  )}
                  {ord.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => handleTransition(ord.id, 'ready_for_pickup')}
                      className="px-4 py-2.5 rounded-lg bg-[#12D9FF] text-[#071B3A] text-xs font-bold cursor-pointer"
                    >
                      Mark Ready for Pickup
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: MENU MANAGEMENT */}
      {tab === 'menu' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddMenu}
            className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 space-y-3"
          >
            <h2 className="font-display text-base font-bold text-[#071B3A] flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              Add Menu Item
            </h2>
            <input
              type="text"
              placeholder="Dish Name *"
              value={newDish.name}
              onChange={(e) => setNewDish((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <input
              type="text"
              placeholder="Category (e.g. Thali & Combos)"
              value={newDish.categoryName}
              onChange={(e) => setNewDish((p) => ({ ...p, categoryName: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                placeholder="Price INR *"
                value={newDish.priceInr}
                onChange={(e) => setNewDish((p) => ({ ...p, priceInr: e.target.value }))}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="number"
                placeholder="Offer INR"
                value={newDish.discountPriceInr}
                onChange={(e) => setNewDish((p) => ({ ...p, discountPriceInr: e.target.value }))}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="number"
                placeholder="Prep mins"
                value={newDish.prepMinutes}
                onChange={(e) => setNewDish((p) => ({ ...p, prepMinutes: e.target.value }))}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#F5F7FA] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#071B3A]">Dish Photo</span>
                {newDish.imageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewDish((p) => ({ ...p, imageUrl: '' }));
                      setDishImageStatus('');
                    }}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Remove Photo
                  </button>
                )}
              </div>
              {newDish.imageUrl && (
                <div className="aspect-[16/10] w-full rounded-lg overflow-hidden border border-slate-200 bg-white">
                  <SafeFoodImage
                    src={newDish.imageUrl}
                    alt={newDish.name || 'Dish preview'}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <label className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-white border border-slate-300 hover:border-[#071B3A] text-xs font-bold text-[#071B3A] cursor-pointer transition-colors">
                <Upload className="w-4 h-4 text-[#071B3A]" />
                <span>{newDish.imageUrl ? 'Change Photo from Gallery' : 'Upload Dish Photo from Gallery'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleDishGalleryPick(e.target.files?.[0], 'new');
                    e.target.value = '';
                  }}
                />
              </label>
              {dishImageStatus && !editingDish && (
                <p className="text-[11px] font-medium text-emerald-700">{dishImageStatus}</p>
              )}
              <input
                type="text"
                placeholder="Or paste Dish Image URL (optional)"
                value={newDish.imageUrl.startsWith('data:') ? '' : newDish.imageUrl}
                onChange={(e) => setNewDish((p) => ({ ...p, imageUrl: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <input
              type="text"
              placeholder="Variants (e.g. Half:0, Full:80)"
              value={newDish.variantsText}
              onChange={(e) => setNewDish((p) => ({ ...p, variantsText: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <input
              type="text"
              placeholder="Add-ons (e.g. Extra Cheese:40, Buttermilk:25)"
              value={newDish.addonsText}
              onChange={(e) => setNewDish((p) => ({ ...p, addonsText: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <textarea
              rows={2}
              placeholder="Short description..."
              value={newDish.description}
              onChange={(e) => setNewDish((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <div className="flex items-center gap-4 text-xs font-semibold text-[#152238]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newDish.isVeg}
                  onChange={(e) => setNewDish((p) => ({ ...p, isVeg: e.target.checked }))}
                />
                Pure Veg
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newDish.isPopular}
                  onChange={(e) => setNewDish((p) => ({ ...p, isPopular: e.target.checked }))}
                />
                Popular Dish
              </label>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
            >
              Publish Dish
            </button>
          </form>

          <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
            {menuItems.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                    <SafeFoodImage
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      {item.categoryName} · {item.isVeg ? 'Veg' : 'Non-Veg'} · {item.prepMinutes} mins
                      {item.isPopular ? ' · Bestseller' : ''}
                    </p>
                    <p className="text-sm font-bold text-[#071B3A] truncate">{item.name}</p>
                    <p className="text-xs font-semibold text-[#071B3A] tabular-nums">
                      ₹{item.discountPriceInr ?? item.priceInr}
                      {item.discountPriceInr ? (
                        <span className="ml-1.5 line-through text-slate-400">₹{item.priceInr}</span>
                      ) : null}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingDish({
                        id: item.id,
                        name: item.name,
                        categoryName: item.categoryName,
                        description: item.description,
                        priceInr: String(item.priceInr),
                        discountPriceInr: item.discountPriceInr ? String(item.discountPriceInr) : '',
                        imageUrl: item.imageUrl,
                        isVeg: item.isVeg,
                        isPopular: item.isPopular,
                        prepMinutes: String(item.prepMinutes),
                        variantsText: parseVariantsText(item.variantsJson),
                        addonsText: parseAddonsText(item.addonsJson),
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleDishAvailability(item)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      item.isSoldOut
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-slate-200 text-[#071B3A]'
                    }`}
                  >
                    {item.isSoldOut ? 'Sold Out' : 'In Stock'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteDish(item.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Delete item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: KITCHEN SETTINGS */}
      {tab === 'settings' && (
        <RestaurantSettingsEditor restaurant={restaurant} onSaved={loadOverview} />
      )}

      {/* TAB 4: FINANCIALS & SUBSCRIPTION */}
      {tab === 'subscription' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-lg font-bold text-[#071B3A]">
                Sales &amp; Payout Summary
              </h2>
              <button
                type="button"
                onClick={handleDownloadCsvReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Sales CSV
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 tabular-nums">
              {[
                { label: 'Weekly Sales', value: `₹${kpis.weeklySalesInr ?? 0}` },
                { label: 'Monthly Sales', value: `₹${kpis.monthlySalesInr ?? 0}` },
                { label: 'Online Payments', value: `₹${kpis.onlineRevenueInr ?? 0}` },
                { label: 'COD Revenue', value: `₹${kpis.codRevenueInr ?? 0}` },
                { label: 'Refunds Deducted', value: `₹${kpis.refundsTotalInr ?? 0}` },
              ].map((stat) => (
                <div key={stat.label} className="p-3.5 rounded-lg border border-slate-200 bg-[#F5F7FA]">
                  <span className="text-xs text-slate-500 block">{stat.label}</span>
                  <strong className="mt-1 font-display text-lg text-[#071B3A] block">
                    {stat.value}
                  </strong>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-[#071B3A]">
                Active Subscription Plan
              </h2>
              {subscription ? (
                <div className="text-sm space-y-2 tabular-nums">
                  <p>
                    Status: <strong className="uppercase">{subscription.status}</strong> (Payment:{' '}
                    <strong>{subscription.paymentStatus}</strong>)
                  </p>
                  <p>Plan Amount: ₹{subscription.amountInr}</p>
                  <p>Expiry Date: {new Date(subscription.expiryDate).toLocaleDateString('en-IN')}</p>
                  <p className="text-xs text-slate-500">
                    Platform Commission Rate: {restaurant.commissionRate}%
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-500">No subscription record assigned yet.</p>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-[#071B3A]">
                Subscription Payment Receipts
              </h2>
              {subscriptionPayments.length === 0 ? (
                <p className="text-sm text-slate-500">No payment receipts logged.</p>
              ) : (
                subscriptionPayments.map((sp) => (
                  <div
                    key={sp.id}
                    className="p-3 rounded-lg border border-slate-200 text-xs flex justify-between tabular-nums"
                  >
                    <div>
                      <strong className="text-[#071B3A]">{sp.receiptNumber}</strong>
                      <p className="text-slate-500">
                        {sp.paymentMethod.toUpperCase()} · {sp.paymentStatus}
                      </p>
                    </div>
                    <strong className="text-[#071B3A]">₹{sp.amountInr}</strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: REVIEWS */}
      {tab === 'reviews' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {reviews.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No customer reviews yet.</p>
          ) : (
            reviews.map((r) => (
              <div key={r.id} className="p-5 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <strong className="text-[#071B3A]">Rating: {r.rating}/5</strong>
                  <div className="flex items-center gap-3">
                    {r.isFlagged ? (
                      <span className="text-[11px] font-semibold text-amber-700">
                        Flagged for Moderation
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleFlagReview(r.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Flag className="w-3 h-3" />
                        Report
                      </button>
                    )}
                    <span className="text-slate-400">
                      {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                <p className="text-sm text-slate-700">{r.comment}</p>
                {r.restaurantReply ? (
                  <p className="text-xs bg-[#F5F7FA] p-2.5 rounded-lg text-slate-600">
                    <strong>Replied:</strong> {r.restaurantReply}
                  </p>
                ) : (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyText[r.id] ?? ''}
                      onChange={(e) => setReplyText((p) => ({ ...p, [r.id]: e.target.value }))}
                      placeholder="Write kitchen reply..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReplyReview(r.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* EDIT DISH MODAL */}
      {editingDish && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedDish}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#071B3A]">Edit Menu Item</h3>
              <button
                type="button"
                onClick={() => setEditingDish(null)}
                className="text-slate-400 hover:text-[#071B3A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editingDish.name}
              onChange={(e) => setEditingDish((p) => (p ? { ...p, name: e.target.value } : p))}
              placeholder="Dish Name"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <input
              type="text"
              value={editingDish.categoryName}
              onChange={(e) =>
                setEditingDish((p) => (p ? { ...p, categoryName: e.target.value } : p))
              }
              placeholder="Category"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                required
                value={editingDish.priceInr}
                onChange={(e) => setEditingDish((p) => (p ? { ...p, priceInr: e.target.value } : p))}
                placeholder="Price INR"
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="number"
                value={editingDish.discountPriceInr}
                onChange={(e) =>
                  setEditingDish((p) => (p ? { ...p, discountPriceInr: e.target.value } : p))
                }
                placeholder="Offer INR"
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="number"
                value={editingDish.prepMinutes}
                onChange={(e) =>
                  setEditingDish((p) => (p ? { ...p, prepMinutes: e.target.value } : p))
                }
                placeholder="Prep mins"
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#F5F7FA] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#071B3A]">
                  Dish Image{' '}
                  {editingDish.imageUrl.startsWith('data:')
                    ? `(${formatDataUrlSizeKb(editingDish.imageUrl)} KB)`
                    : ''}
                </span>
                {editingDish.imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingDish((p) => (p ? { ...p, imageUrl: '' } : p))
                    }
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Remove Photo
                  </button>
                )}
              </div>
              {editingDish.imageUrl && (
                <div className="aspect-[16/10] w-full rounded-lg overflow-hidden border border-slate-200 bg-white">
                  <SafeFoodImage
                    src={editingDish.imageUrl}
                    alt={editingDish.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <label className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-300 hover:border-[#071B3A] text-xs font-bold text-[#071B3A] cursor-pointer">
                <Upload className="w-4 h-4 text-[#071B3A]" />
                <span>Upload New Photo from Gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleDishGalleryPick(e.target.files?.[0], 'edit');
                    e.target.value = '';
                  }}
                />
              </label>
              {dishImageStatus && (
                <p className="text-[11px] font-medium text-emerald-700">{dishImageStatus}</p>
              )}
              <input
                type="text"
                value={editingDish.imageUrl.startsWith('data:') ? '' : editingDish.imageUrl}
                onChange={(e) =>
                  setEditingDish((p) => (p ? { ...p, imageUrl: e.target.value } : p))
                }
                placeholder="Or paste Image URL"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <input
              type="text"
              value={editingDish.variantsText}
              onChange={(e) =>
                setEditingDish((p) => (p ? { ...p, variantsText: e.target.value } : p))
              }
              placeholder="Variants (e.g. Regular:0, Large:60)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <input
              type="text"
              value={editingDish.addonsText}
              onChange={(e) =>
                setEditingDish((p) => (p ? { ...p, addonsText: e.target.value } : p))
              }
              placeholder="Add-ons (e.g. Extra Cheese:40)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <textarea
              rows={2}
              value={editingDish.description}
              onChange={(e) =>
                setEditingDish((p) => (p ? { ...p, description: e.target.value } : p))
              }
              placeholder="Description"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <div className="flex items-center gap-4 text-xs font-semibold text-[#152238]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingDish.isVeg}
                  onChange={(e) =>
                    setEditingDish((p) => (p ? { ...p, isVeg: e.target.checked } : p))
                  }
                />
                Pure Veg
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingDish.isPopular}
                  onChange={(e) =>
                    setEditingDish((p) => (p ? { ...p, isPopular: e.target.checked } : p))
                  }
                />
                Popular Dish
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDish(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Save Dish
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const RestaurantSettingsEditor: React.FC<{ restaurant: Restaurant; onSaved: () => void }> = ({
  restaurant,
  onSaved,
}) => {
  const initialPhotos = (() => {
    try {
      const arr = JSON.parse(restaurant.photosJson || '[]') as string[];
      return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch {
      return [];
    }
  })();

  const [form, setForm] = useState({
    openingHours: restaurant.openingHours,
    phone: restaurant.phone,
    email: restaurant.email,
    address: restaurant.address,
    city: restaurant.city,
    postalCode: restaurant.postalCode,
    lat: String(restaurant.lat),
    lng: String(restaurant.lng),
    cuisine: restaurant.cuisine,
    category: restaurant.category,
    description: restaurant.description,
    logoUrl: restaurant.logoUrl,
    coverImageUrl: restaurant.coverImageUrl,
    fssaiNumber: restaurant.fssaiNumber,
    gstNumber: restaurant.gstNumber || '',
    bankAccountMask: restaurant.bankAccountMask || '',
    minOrderAmount: String(restaurant.minOrderAmount),
    deliveryFee: String(restaurant.deliveryFee),
    avgPrepMinutes: String(restaurant.avgPrepMinutes),
    deliveryMode: restaurant.deliveryMode,
    isVegOnly: restaurant.isVegOnly,
  });
  const [photos, setPhotos] = useState<string[]>(initialPhotos);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [imgStatus, setImgStatus] = useState('');
  const [saved, setSaved] = useState(false);

  const handleUploadCover = async (file: File | undefined) => {
    if (!file) return;
    setImgStatus('');
    try {
      const { dataUrl, approxKb } = await compressGalleryImage(file, {
        maxDimension: 1200,
        quality: 0.82,
      });
      setForm((p) => ({ ...p, coverImageUrl: dataUrl }));
      setImgStatus(`Restaurant cover photo ready (${approxKb} KB). Click Save Kitchen Settings.`);
    } catch (err) {
      setImgStatus(err instanceof Error ? err.message : 'Failed to load cover photo.');
    }
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setImgStatus('');
    try {
      const { dataUrl, approxKb } = await compressGalleryImage(file, {
        maxDimension: 512,
        quality: 0.85,
      });
      setForm((p) => ({ ...p, logoUrl: dataUrl }));
      setImgStatus(`Restaurant logo ready (${approxKb} KB). Click Save Kitchen Settings.`);
    } catch (err) {
      setImgStatus(err instanceof Error ? err.message : 'Failed to load logo.');
    }
  };

  const handleUploadGalleryPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImgStatus('');
    const added: string[] = [];
    try {
      for (const file of Array.from(files).slice(0, 6)) {
        const { dataUrl } = await compressGalleryImage(file, {
          maxDimension: 960,
          quality: 0.8,
        });
        added.push(dataUrl);
      }
      setPhotos((prev) => [...prev, ...added].slice(0, 10));
      setImgStatus(`Added ${added.length} restaurant gallery photo(s). Click Save Kitchen Settings.`);
    } catch (err) {
      setImgStatus(err instanceof Error ? err.message : 'Failed to process gallery photos.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setImgStatus('');
    const res = await authFetch('/api/restaurant-portal/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        restaurantId: restaurant.id,
        ...form,
        lat: Number(form.lat),
        lng: Number(form.lng),
        minOrderAmount: Number(form.minOrderAmount),
        deliveryFee: Number(form.deliveryFee),
        avgPrepMinutes: Number(form.avgPrepMinutes),
        photos,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setImgStatus(err.error || 'Could not save kitchen settings.');
      return;
    }
    setSaved(true);
    onSaved();
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white rounded-xl border border-slate-200 p-6 max-w-5xl space-y-6"
    >
      {/* Restaurant Visual Branding & Gallery Upload Section */}
      <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#071B3A] flex items-center gap-2">
              <ImagePlus className="w-4 h-4 text-[#071B3A]" />
              Restaurant Images (Cover, Logo &amp; Ambience Gallery)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Upload photos directly from your phone or computer gallery, or paste an image URL.
            </p>
          </div>
          {imgStatus && (
            <span className="text-xs font-semibold text-emerald-700">{imgStatus}</span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Restaurant Cover Photo */}
          <div className="md:col-span-7 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#071B3A]">Restaurant Cover Image</span>
              {form.coverImageUrl && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, coverImageUrl: '' }))}
                  className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="aspect-[16/9] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
              <SafeFoodImage
                src={form.coverImageUrl}
                alt={`${restaurant.name} Cover`}
                className="w-full h-full object-cover"
              />
            </div>
            <label className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer">
              <Upload className="w-4 h-4 text-[#12D9FF]" />
              <span>Upload Cover Photo from Gallery</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void handleUploadCover(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <input
              type="text"
              placeholder="Or paste Cover Image URL"
              value={form.coverImageUrl.startsWith('data:') ? '' : form.coverImageUrl}
              onChange={(e) => setForm((p) => ({ ...p, coverImageUrl: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
          </div>

          {/* Restaurant Logo */}
          <div className="md:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#071B3A]">Restaurant Logo</span>
                {form.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, logoUrl: '' }))}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="w-28 h-28 mx-auto rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <SafeFoodImage
                  src={form.logoUrl}
                  alt={`${restaurant.name} Logo`}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-300 hover:border-[#071B3A] bg-white text-[#071B3A] text-xs font-bold cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Upload Logo from Gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadLogo(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <input
                type="text"
                placeholder="Or paste Logo Image URL"
                value={form.logoUrl.startsWith('data:') ? '' : form.logoUrl}
                onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Restaurant Ambience / Kitchen Gallery */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#071B3A]">
              Restaurant Gallery Photos ({photos.length}/10)
            </span>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12D9FF] text-[#071B3A] text-xs font-extrabold cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Add Photos from Gallery</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleUploadGalleryPhotos(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {photos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
              {photos.map((photo, idx) => (
                <div
                  key={`${idx}-${photo.slice(0, 24)}`}
                  className="relative aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
                >
                  <SafeFoodImage
                    src={photo}
                    alt={`${restaurant.name} photo ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-rose-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={galleryUrlInput}
              onChange={(e) => setGalleryUrlInput(e.target.value)}
              placeholder="Or add photo by HTTPS URL..."
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const clean = galleryUrlInput.trim();
                if (!clean) return;
                setPhotos((prev) => [...prev, clean].slice(0, 10));
                setGalleryUrlInput('');
              }}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A] hover:bg-slate-50 cursor-pointer"
            >
              Add URL
            </button>
          </div>
        </div>
      </div>

      {/* Kitchen Operations & Compliance Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Opening Hours</label>
          <input
            type="text"
            value={form.openingHours}
            onChange={(e) => setForm((p) => ({ ...p, openingHours: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Kitchen Phone</label>
          <input
            type="text"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Kitchen Email</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-xs font-semibold text-slate-600 block mb-1">Street Address</label>
          <input
            type="text"
            value={form.address}
            onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">City &amp; PIN</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <input
              type="text"
              value={form.postalCode}
              onChange={(e) => setForm((p) => ({ ...p, postalCode: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">GPS Lat / Lng</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.0001"
              value={form.lat}
              onChange={(e) => setForm((p) => ({ ...p, lat: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs tabular-nums"
            />
            <input
              type="number"
              step="0.0001"
              value={form.lng}
              onChange={(e) => setForm((p) => ({ ...p, lng: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs tabular-nums"
            />
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Cuisines</label>
          <input
            type="text"
            value={form.cuisine}
            onChange={(e) => setForm((p) => ({ ...p, cuisine: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Delivery Mode</label>
          <select
            value={form.deliveryMode}
            onChange={(e) => setForm((p) => ({ ...p, deliveryMode: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          >
            <option value="platform">Platform Delivery Partners</option>
            <option value="restaurant">Own Delivery Staff</option>
            <option value="both">Both Allowed</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Minimum Order (₹)</label>
          <input
            type="number"
            value={form.minOrderAmount}
            onChange={(e) => setForm((p) => ({ ...p, minOrderAmount: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Delivery Fee (₹)</label>
          <input
            type="number"
            value={form.deliveryFee}
            onChange={(e) => setForm((p) => ({ ...p, deliveryFee: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">Avg Prep Minutes</label>
          <input
            type="number"
            value={form.avgPrepMinutes}
            onChange={(e) => setForm((p) => ({ ...p, avgPrepMinutes: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">FSSAI Number</label>
          <input
            type="text"
            value={form.fssaiNumber}
            onChange={(e) => setForm((p) => ({ ...p, fssaiNumber: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">GSTIN Number</label>
          <input
            type="text"
            value={form.gstNumber}
            onChange={(e) => setForm((p) => ({ ...p, gstNumber: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600 block mb-1">
            Payout Bank Account (Masked)
          </label>
          <input
            type="text"
            value={form.bankAccountMask}
            onChange={(e) => setForm((p) => ({ ...p, bankAccountMask: e.target.value }))}
            placeholder="XXXX1234"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="text-xs font-semibold text-slate-600 block mb-1">Kitchen Description</label>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#152238]">
            <input
              type="checkbox"
              checked={form.isVegOnly}
              onChange={(e) => setForm((p) => ({ ...p, isVegOnly: e.target.checked }))}
            />
            Pure Vegetarian Kitchen
          </label>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
        <span className="text-xs text-emerald-700 font-medium">
          {saved ? 'Kitchen profile, photos & settings saved.' : ''}
        </span>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
        >
          Save Kitchen Settings
        </button>
      </div>
    </form>
  );
};

