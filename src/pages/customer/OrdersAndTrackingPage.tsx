import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, FileText, Phone, RefreshCw, RotateCcw, Star } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { LiveTrackingMap } from '../../components/LiveTrackingMap.tsx';
import type { OrderItem, OrderRecord, Restaurant } from '../../types/taqvion.ts';

const STATUS_STEPS = [
  { key: 'order_placed', label: 'Order Placed' },
  { key: 'restaurant_accepted', label: 'Restaurant Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready_for_pickup', label: 'Ready for Pickup' },
  { key: 'delivery_partner_assigned', label: 'Delivery Partner Assigned' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'on_the_way', label: 'On the Way' },
  { key: 'delivered', label: 'Delivered' },
];

interface OrderDetailPayload {
  order: OrderRecord;
  restaurant: Restaurant | null;
  items: OrderItem[];
  history: Array<{ id: number; toStatus: string; note: string; createdAt: string }>;
  deliveryPartner: {
    id: number;
    fullName: string;
    mobile: string;
    vehicleType: string;
    vehicleNumber: string;
    currentLat: number;
    currentLng: number;
    rating: number;
  } | null;
  latestLocation: { lat: number; lng: number } | null;
}

export const OrdersAndTrackingPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { dbUser, loginWithGoogle, lastRealtimeEvent, subscribeChannel } = useAuth();
  const { addItem, clearCart } = useCart();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [detail, setDetail] = useState<OrderDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewDone, setReviewDone] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const loadOrders = useCallback(async () => {
    if (!dbUser) {
      setLoading(false);
      return;
    }
    try {
      if (id) {
        const res = await authFetch(`/api/orders/${id}`);
        if (res.ok) {
          const data = (await res.json()) as OrderDetailPayload;
          setDetail(data);
        }
      } else {
        const res = await authFetch('/api/orders/my');
        if (res.ok) {
          const data = (await res.json()) as { orders: OrderRecord[] };
          setOrders(data.orders ?? []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [dbUser, id]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (id && dbUser) {
      subscribeChannel(`order:${id}`);
    }
  }, [id, dbUser, subscribeChannel]);

  useEffect(() => {
    if (!lastRealtimeEvent) return;
    if (
      lastRealtimeEvent.type === 'order:updated' ||
      lastRealtimeEvent.type === 'partner:assigned' ||
      lastRealtimeEvent.type === 'delivery:location'
    ) {
      void loadOrders();
    }
  }, [lastRealtimeEvent, loadOrders]);

  const handleReorder = (ord: OrderRecord) => {
    if (!ord.items || ord.items.length === 0) return;
    clearCart();
    for (const item of ord.items) {
      addItem(
        {
          cartLineId: `${item.menuItemId ?? item.id}:${item.variantName}`,
          menuItemId: item.menuItemId ?? 0,
          restaurantId: ord.restaurantId,
          restaurantName: ord.restaurantName ?? 'Restaurant',
          name: item.itemName,
          basePriceInr: item.unitPriceInr,
          variantName: item.variantName,
          variantDeltaInr: 0,
          addons: [],
          quantity: item.quantity,
          specialNotes: item.specialNotes,
          isVeg: true,
          imageUrl: '',
        },
        true,
      );
    }
    navigate('/cart');
  };

  const handleCancelOrder = async () => {
    if (!detail) return;
    const res = await authFetch(`/api/orders/${detail.order.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Cancelled by customer before preparation' }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedbackMsg(body.error || 'Could not cancel order.');
      return;
    }
    setFeedbackMsg('Order cancelled.');
    void loadOrders();
  };

  const handleRefundRequest = async () => {
    if (!detail || !refundReason.trim()) return;
    const res = await authFetch(`/api/orders/${detail.order.id}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason: refundReason.trim() }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedbackMsg(body.error || 'Could not request refund.');
      return;
    }
    setRefundReason('');
    setFeedbackMsg('Refund request submitted for admin review.');
    void loadOrders();
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const res = await authFetch('/api/reviews', {
      method: 'POST',
      body: JSON.stringify({
        restaurantId: detail.order.restaurantId,
        orderId: detail.order.id,
        rating: reviewRating,
        comment: reviewComment,
      }),
    });
    if (res.ok) {
      setReviewDone(true);
    }
  };

  const handleDownloadInvoice = () => {
    if (!detail) return;
    const lines = [
      `TAQVION FOOD — TAX INVOICE`,
      `Order Number: ${detail.order.orderNumber}`,
      `Date: ${new Date(detail.order.createdAt).toLocaleString()}`,
      `Restaurant: ${detail.restaurant?.name ?? 'Partner Kitchen'}`,
      `Delivery Address: ${detail.order.deliveryAddressText}`,
      `Payment: ${detail.order.paymentMethod.toUpperCase()} (${detail.order.paymentStatus})`,
      `----------------------------------------`,
      ...detail.items.map(
        (it) => `${it.quantity} x ${it.itemName} (${it.variantName || 'Std'}) = INR ${it.lineTotalInr}`,
      ),
      `----------------------------------------`,
      `Subtotal: INR ${detail.order.subtotalInr}`,
      `Delivery Fee: INR ${detail.order.deliveryFeeInr}`,
      `Taxes (5%): INR ${detail.order.taxInr}`,
      `Discount: -INR ${detail.order.discountInr}`,
      `GRAND TOTAL: INR ${detail.order.grandTotalInr}`,
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Invoice-${detail.order.orderNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!dbUser) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">
          Sign in to track your orders
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          View live order progress, delivery OTPs, invoices, and past orders.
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
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  // Detail / Live Tracking View
  if (id && detail) {
    const { order, restaurant, items, history, deliveryPartner, latestLocation } = detail;
    const currentIdx = STATUS_STEPS.findIndex((s) => s.key === order.status);
    const isTerminalSpecial = ['cancelled', 'refund_processing', 'refunded'].includes(order.status);

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link to="/orders" className="text-xs font-semibold text-slate-500 hover:text-[#071B3A]">
              ← Back to My Orders
            </Link>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#071B3A] tabular-nums">
              Order {order.orderNumber}
            </h1>
            <p className="text-xs text-slate-600">
              {restaurant?.name} · {order.paymentMethod.toUpperCase()} ({order.paymentStatus.replaceAll('_', ' ')}) · ETA {order.estimatedMinutes} mins
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadOrders}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#071B3A] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleDownloadInvoice}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Download Invoice
            </button>
          </div>
        </div>

        {feedbackMsg && (
          <div className="rounded-lg bg-white border border-slate-200 px-4 py-3 text-xs font-semibold text-[#071B3A]">
            {feedbackMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Live Map & Status Timeline */}
          <div className="lg:col-span-7 space-y-6">
            <LiveTrackingMap
              restaurantName={restaurant?.name ?? 'Restaurant'}
              restaurantLat={restaurant?.lat ?? 23.5969}
              restaurantLng={restaurant?.lng ?? 72.963}
              deliveryAddress={order.deliveryAddressText}
              deliveryLat={order.deliveryLat}
              deliveryLng={order.deliveryLng}
              partnerName={deliveryPartner?.fullName}
              partnerLat={latestLocation?.lat ?? deliveryPartner?.currentLat}
              partnerLng={latestLocation?.lng ?? deliveryPartner?.currentLng}
              status={order.status}
            />

            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#071B3A]">
                  Order Status Timeline
                </h2>
                <span className="text-xs font-mono font-bold text-[#071B3A] tabular-nums">
                  Delivery OTP: {order.deliveryOtp}
                </span>
              </div>

              {isTerminalSpecial ? (
                <div className="mt-4 p-4 rounded-lg bg-[#F5F7FA] border border-slate-200 text-sm font-semibold text-[#071B3A]">
                  Current Status: {order.status.replaceAll('_', ' ').toUpperCase()}
                  {order.cancellationReason && (
                    <p className="mt-1 text-xs font-normal text-slate-600">
                      Reason: {order.cancellationReason}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  {STATUS_STEPS.map((step, idx) => {
                    const reached = currentIdx >= idx;
                    return (
                      <div key={step.key} className="flex items-center gap-3">
                        <CheckCircle2
                          className={`w-5 h-5 shrink-0 ${
                            reached ? 'text-[#071B3A]' : 'text-slate-300'
                          }`}
                        />
                        <span
                          className={`text-sm ${
                            reached ? 'font-semibold text-[#071B3A]' : 'text-slate-400'
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-6 pt-4 border-t border-slate-100 space-y-2">
                <h3 className="text-xs font-bold text-slate-500">Activity Log</h3>
                {history.map((h) => (
                  <div key={h.id} className="text-xs text-slate-600 flex justify-between gap-2">
                    <span>
                      <strong className="text-[#071B3A]">{h.toStatus.replaceAll('_', ' ')}</strong> —{' '}
                      {h.note}
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {new Date(h.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Delivery Partner, Summary, Actions & Review */}
          <div className="lg:col-span-5 space-y-6">
            {deliveryPartner && (
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="font-display text-base font-bold text-[#071B3A]">
                  Delivery Partner
                </h2>
                <p className="mt-1 text-sm font-semibold text-[#152238]">
                  {deliveryPartner.fullName}
                </p>
                <p className="text-xs text-slate-500">
                  {deliveryPartner.vehicleType} · {deliveryPartner.vehicleNumber} · Rating{' '}
                  {deliveryPartner.rating.toFixed(1)}
                </p>
                <a
                  href={`tel:${deliveryPartner.mobile}`}
                  className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5F7FA] border border-slate-200 text-xs font-semibold text-[#071B3A]"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call {deliveryPartner.mobile}
                </a>
              </div>
            )}

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-[#071B3A]">Receipt Summary</h2>
              <div className="divide-y divide-slate-100">
                {items.map((it) => (
                  <div key={it.id} className="py-2 flex justify-between text-xs tabular-nums">
                    <span>
                      {it.quantity} × {it.itemName}
                      {it.variantName ? ` (${it.variantName})` : ''}
                    </span>
                    <span className="font-semibold text-[#071B3A]">₹{it.lineTotalInr}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-200 space-y-1 text-xs tabular-nums text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>₹{order.subtotalInr}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery + GST</span>
                  <span>₹{order.deliveryFeeInr + order.taxInr}</span>
                </div>
                {order.discountInr > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span>–₹{order.discountInr}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-[#071B3A] pt-1">
                  <span>Grand Total</span>
                  <span>₹{order.grandTotalInr}</span>
                </div>
              </div>

              {['order_placed', 'restaurant_accepted'].includes(order.status) && (
                <button
                  type="button"
                  onClick={handleCancelOrder}
                  className="w-full py-2.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50 cursor-pointer"
                >
                  Cancel Order
                </button>
              )}

              {order.paymentStatus === 'paid' && !['refund_processing', 'refunded'].includes(order.status) && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <input
                    type="text"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Issue with order? Enter refund reason..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleRefundRequest}
                    className="w-full py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A] hover:bg-slate-50 cursor-pointer"
                  >
                    Request Refund
                  </button>
                </div>
              )}
            </div>

            {order.status === 'delivered' && !reviewDone && (
              <form
                onSubmit={handleSubmitReview}
                className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
              >
                <h2 className="font-display text-base font-bold text-[#071B3A]">
                  Rate Your Experience
                </h2>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= reviewRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="How was the food packaging and delivery?"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                >
                  Submit Review
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Orders List View
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#071B3A]">My Orders</h1>
        <Link
          to="/restaurants"
          className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
        >
          Order Food
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="mt-8 bg-white rounded-xl border border-slate-200 p-10 text-center">
          <p className="text-base font-semibold text-[#071B3A]">No orders placed yet</p>
          <p className="mt-1 text-sm text-slate-500">
            Once you place an order, live status tracking and invoices appear here.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.map((ord) => (
            <div
              key={ord.id}
              className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {ord.orderNumber} · {new Date(ord.createdAt).toLocaleString()} ·{' '}
                  {ord.status.replaceAll('_', ' ')}
                </p>
                <h2 className="mt-1 font-display text-lg font-bold text-[#071B3A]">
                  {ord.restaurantName}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {ord.items?.map((i) => `${i.quantity} × ${i.itemName}`).join(', ')}
                </p>
                <p className="mt-1 text-sm font-bold text-[#071B3A] tabular-nums">
                  ₹{ord.grandTotalInr} · {ord.paymentMethod.toUpperCase()} ({ord.paymentStatus.replaceAll('_', ' ')})
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleReorder(ord)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A] hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reorder
                </button>
                <Link
                  to={`/orders/${ord.id}`}
                  className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
                >
                  Track Live
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
