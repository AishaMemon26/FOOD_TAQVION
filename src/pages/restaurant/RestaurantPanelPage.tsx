import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, RefreshCw, Store, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { MenuItem, OrderRecord, Restaurant } from '../../types/taqvion.ts';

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
    totalSalesInr: number;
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
    createdAt: string;
  }>;
  subscription: {
    id: number;
    status: string;
    paymentStatus: string;
    startDate: string;
    expiryDate: string;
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

export const RestaurantPanelPage: React.FC = () => {
  const { dbUser, lastRealtimeEvent, loginWithGoogle } = useAuth();
  const [selectedRestId, setSelectedRestId] = useState<number | undefined>(undefined);
  const [data, setData] = useState<RestaurantOverviewPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'orders' | 'menu' | 'settings' | 'subscription' | 'reviews'>('orders');

  // Menu form state
  const [newDish, setNewDish] = useState({
    name: '',
    categoryName: 'Main Course',
    description: '',
    priceInr: '',
    isVeg: true,
    prepMinutes: '20',
  });
  const [replyText, setReplyText] = useState<Record<number, string>>({});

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
    await authFetch(`/api/restaurant-portal/orders/${orderId}/transition`, {
      method: 'POST',
      body: JSON.stringify({ nextStatus, restaurantId: data.restaurant.id }),
    });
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
        isVeg: newDish.isVeg,
        prepMinutes: Number(newDish.prepMinutes || 20),
      }),
    });
    if (res.ok) {
      setNewDish({
        name: '',
        categoryName: 'Main Course',
        description: '',
        priceInr: '',
        isVeg: true,
        prepMinutes: '20',
      });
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

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">Restaurant Owner Panel</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your approved restaurant owner account to manage live orders and menus.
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
        <div>
          <p className="text-xs text-[#12D9FF] font-semibold">
            Restaurant Kitchen Console · Delivery Mode: {restaurant.deliveryMode.toUpperCase()}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">{restaurant.name}</h1>
          <p className="text-xs text-white/75">
            {restaurant.address} · FSSAI {restaurant.fssaiNumber}
          </p>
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
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync
          </button>
        </div>
      </div>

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
          { id: 'settings', label: 'Kitchen Settings' },
          { id: 'subscription', label: 'Subscription & Sales' },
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
                    Status: <strong className="text-[#071B3A]">{ord.status.replaceAll('_', ' ')}</strong>
                  </p>
                  <p className="text-sm font-bold text-[#071B3A] tabular-nums">
                    ₹{ord.grandTotalInr} · {ord.paymentMethod.toUpperCase()} (
                    {ord.paymentStatus.replaceAll('_', ' ')})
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

                <div className="flex flex-wrap lg:flex-col items-stretch justify-center gap-2 shrink-0 min-w-[190px]">
                  {ord.status === 'order_placed' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleTransition(ord.id, 'restaurant_accepted')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                      >
                        <Check className="w-4 h-4 text-[#12D9FF]" />
                        Accept Order
                      </button>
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
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Price INR *"
                value={newDish.priceInr}
                onChange={(e) => setNewDish((p) => ({ ...p, priceInr: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
              <input
                type="number"
                placeholder="Prep mins"
                value={newDish.prepMinutes}
                onChange={(e) => setNewDish((p) => ({ ...p, prepMinutes: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Short description..."
              value={newDish.description}
              onChange={(e) => setNewDish((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-semibold text-[#152238]">
              <input
                type="checkbox"
                checked={newDish.isVeg}
                onChange={(e) => setNewDish((p) => ({ ...p, isVeg: e.target.checked }))}
              />
              Pure Vegetarian Dish
            </label>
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
                <div>
                  <p className="text-xs text-slate-500">
                    {item.categoryName} · {item.isVeg ? 'Veg' : 'Non-Veg'} · {item.prepMinutes} mins
                  </p>
                  <p className="text-sm font-bold text-[#071B3A]">{item.name}</p>
                  <p className="text-xs font-semibold text-[#071B3A] tabular-nums">
                    ₹{item.discountPriceInr ?? item.priceInr}
                  </p>
                </div>
                <div className="flex items-center gap-2">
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

      {/* TAB 4: SUBSCRIPTION & SALES */}
      {tab === 'subscription' && (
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
                <p>Expiry Date: {new Date(subscription.expiryDate).toLocaleDateString()}</p>
                <p className="text-xs text-slate-500">
                  Commission Rate Configured by Platform: {restaurant.commissionRate}%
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
      )}

      {/* TAB 5: REVIEWS */}
      {tab === 'reviews' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {reviews.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No customer reviews yet.</p>
          ) : (
            reviews.map((r) => (
              <div key={r.id} className="p-5 space-y-2">
                <div className="flex justify-between text-xs">
                  <strong className="text-[#071B3A]">Rating: {r.rating}/5</strong>
                  <span className="text-slate-400">{new Date(r.createdAt).toLocaleDateString()}</span>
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
    </div>
  );
};

const RestaurantSettingsEditor: React.FC<{ restaurant: Restaurant; onSaved: () => void }> = ({
  restaurant,
  onSaved,
}) => {
  const [openingHours, setOpeningHours] = useState(restaurant.openingHours);
  const [minOrderAmount, setMinOrderAmount] = useState(String(restaurant.minOrderAmount));
  const [deliveryFee, setDeliveryFee] = useState(String(restaurant.deliveryFee));
  const [avgPrepMinutes, setAvgPrepMinutes] = useState(String(restaurant.avgPrepMinutes));
  const [phone, setPhone] = useState(restaurant.phone);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await authFetch('/api/restaurant-portal/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        restaurantId: restaurant.id,
        openingHours,
        minOrderAmount: Number(minOrderAmount),
        deliveryFee: Number(deliveryFee),
        avgPrepMinutes: Number(avgPrepMinutes),
        phone,
      }),
    });
    setSaved(true);
    onSaved();
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white rounded-xl border border-slate-200 p-6 max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-4"
    >
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Opening Hours</label>
        <input
          type="text"
          value={openingHours}
          onChange={(e) => setOpeningHours(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Kitchen Phone</label>
        <input
          type="text"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Minimum Order (₹)</label>
        <input
          type="number"
          value={minOrderAmount}
          onChange={(e) => setMinOrderAmount(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Delivery Fee (₹)</label>
        <input
          type="number"
          value={deliveryFee}
          onChange={(e) => setDeliveryFee(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-slate-600 block mb-1">Avg Prep Minutes</label>
        <input
          type="number"
          value={avgPrepMinutes}
          onChange={(e) => setAvgPrepMinutes(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
        />
      </div>
      <div className="sm:col-span-2 flex items-center justify-between pt-2">
        <span className="text-xs text-emerald-700 font-medium">
          {saved ? 'Kitchen settings updated.' : ''}
        </span>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
        >
          Save Settings
        </button>
      </div>
    </form>
  );
};
