import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, LocateFixed, Minus, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { Restaurant } from '../../types/taqvion.ts';

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

export const CartCheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const { dbUser, addresses, loginWithGoogle, refreshUser } = useAuth();
  const { items, restaurantId, restaurantName, subtotalInr, updateQuantity, removeItem, clearCart } =
    useCart();

  const [restaurantMeta, setRestaurantMeta] = useState<Restaurant | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountInr: number; title: string } | null>(null);
  const [couponError, setCouponError] = useState('');

  const [selectedAddressId, setSelectedAddressId] = useState<number | 'new'>('new');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Himatnagar');
  const [postalCode, setPostalCode] = useState('383001');
  const [lat, setLat] = useState(23.5969);
  const [lng, setLng] = useState(72.963);
  const [contactPhone, setContactPhone] = useState('');
  const [instructions, setInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi' | 'card' | 'netbanking'>('cod');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [testPayDialog, setTestPayDialog] = useState<{
    orderId: number;
    orderNumber: string;
    razorpayOrderId: string;
    amountInr: number;
  } | null>(null);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data: { restaurants: Restaurant[] }) => {
        if (restaurantId) {
          const found = data.restaurants.find((r) => r.id === restaurantId) ?? null;
          setRestaurantMeta(found);
        }
      })
      .catch(() => undefined);
  }, [restaurantId]);

  useEffect(() => {
    if (dbUser?.phone && !contactPhone) {
      setContactPhone(dbUser.phone);
    }
    if (addresses.length > 0 && selectedAddressId === 'new' && !addressLine) {
      const def = addresses.find((a) => a.isDefault) ?? addresses[0];
      setSelectedAddressId(def.id);
    }
  }, [dbUser, addresses, contactPhone, selectedAddressId, addressLine]);

  const deliveryFeeInr = restaurantMeta?.deliveryFee ?? 25;
  const discountInr = appliedCoupon?.discountInr ?? 0;
  const taxInr = Math.round(Math.max(0, subtotalInr - discountInr) * 0.05);
  const grandTotalInr = Math.max(1, subtotalInr - discountInr + deliveryFeeInr + taxInr);

  const handleApplyCoupon = async () => {
    setCouponError('');
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode, subtotalInr }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        code?: string;
        title?: string;
        discountInr?: number;
        error?: string;
      };
      if (!res.ok || !data.valid) {
        setCouponError(data.error || 'Coupon could not be applied.');
        setAppliedCoupon(null);
        return;
      }
      setAppliedCoupon({
        code: data.code!,
        discountInr: data.discountInr!,
        title: data.title!,
      });
    } catch {
      setCouponError('Failed to validate coupon.');
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        if (!addressLine) {
          setAddressLine(
            `GPS Pin (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}), Himatnagar`,
          );
        }
      },
      () => setError('Location permission denied. Enter address manually.'),
    );
  };

  const handlePlaceOrder = async () => {
    setError('');
    if (!dbUser) {
      await loginWithGoogle();
      return;
    }
    if (!restaurantId || items.length === 0) return;

    let finalAddressText = addressLine.trim();
    let finalLat = lat;
    let finalLng = lng;

    if (selectedAddressId !== 'new') {
      const chosen = addresses.find((a) => a.id === selectedAddressId);
      if (chosen) {
        finalAddressText = `${chosen.label}: ${chosen.addressLine}, ${chosen.city} - ${chosen.postalCode}`;
        finalLat = chosen.lat;
        finalLng = chosen.lng;
      }
    } else if (finalAddressText) {
      finalAddressText = `${finalAddressText}, ${city} - ${postalCode}`;
    }

    if (!finalAddressText || !contactPhone.trim()) {
      setError('Please provide a delivery address and contact phone number.');
      return;
    }

    setSubmitting(true);
    try {
      // Save new address cleanly if entered
      if (selectedAddressId === 'new' && addressLine.trim()) {
        await authFetch('/api/addresses', {
          method: 'POST',
          body: JSON.stringify({
            label: 'Home',
            addressLine: addressLine.trim(),
            city,
            postalCode,
            lat,
            lng,
            isDefault: addresses.length === 0,
          }),
        });
        await refreshUser();
      }

      const idempotencyKey = `ord_${dbUser.id}_${restaurantId}_${Math.floor(Date.now() / 5000)}`;
      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId,
          items: items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
            variantName: i.variantName,
            addons: i.addons.map((a) => a.name),
            specialNotes: i.specialNotes,
          })),
          paymentMethod,
          couponCode: appliedCoupon?.code ?? '',
          deliveryAddressText: finalAddressText,
          deliveryLat: finalLat,
          deliveryLng: finalLng,
          contactPhone: contactPhone.trim(),
          specialInstructions: instructions.trim(),
          idempotencyKey,
        }),
      });

      const data = (await res.json()) as {
        order?: { id: number; orderNumber: string; grandTotalInr: number };
        payment?: {
          gateway: string;
          razorpayOrderId: string;
          amountPaise: number;
          testMode: boolean;
        };
        error?: string;
      };

      if (!res.ok || !data.order) {
        setError(data.error || 'Could not place order.');
        setSubmitting(false);
        return;
      }

      if (paymentMethod === 'cod') {
        clearCart();
        navigate(`/orders/${data.order.id}`);
        return;
      }

      const rzpPublicKey = import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined;
      if (rzpPublicKey && window.Razorpay && data.payment && !data.payment.testMode) {
        const rzp = new window.Razorpay({
          key: rzpPublicKey,
          amount: data.payment.amountPaise,
          currency: 'INR',
          name: 'TAQVION FOOD',
          description: `Order ${data.order.orderNumber}`,
          order_id: data.payment.razorpayOrderId,
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            await authFetch('/api/payments/razorpay/verify', {
              method: 'POST',
              body: JSON.stringify({
                orderId: data.order!.id,
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              }),
            });
            clearCart();
            navigate(`/orders/${data.order!.id}`);
          },
        });
        rzp.open();
        setSubmitting(false);
        return;
      }

      // Razorpay Test Mode Checkout Confirmation (verified server-side)
      setTestPayDialog({
        orderId: data.order.id,
        orderNumber: data.order.orderNumber,
        razorpayOrderId: data.payment?.razorpayOrderId ?? '',
        amountInr: data.order.grandTotalInr,
      });
      setSubmitting(false);
    } catch {
      setError('Checkout failed. Please check your connection and try again.');
      setSubmitting(false);
    }
  };

  const confirmTestRazorpayPayment = async () => {
    if (!testPayDialog) return;
    setSubmitting(true);
    try {
      const res = await authFetch('/api/payments/razorpay/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderId: testPayDialog.orderId,
          razorpayOrderId: testPayDialog.razorpayOrderId,
          razorpayPaymentId: `pay_test_${Date.now()}`,
          razorpaySignature: 'test_verified_signature',
        }),
      });
      if (res.ok) {
        clearCart();
        navigate(`/orders/${testPayDialog.orderId}`);
      } else {
        setError('Server payment verification rejected the transaction.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">Your cart is empty</h1>
        <p className="mt-2 text-sm text-slate-600">
          Explore restaurants in Himatnagar &amp; Sabarkantha to add dishes to your order.
        </p>
        <Link
          to="/restaurants"
          className="mt-6 inline-block px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold"
        >
          Browse Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#071B3A]">
        Checkout — {restaurantName}
      </h1>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Delivery Address, Instructions, Payment */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#071B3A]">1. Delivery Address</h2>
              <button
                type="button"
                onClick={handleUseGps}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#071B3A] hover:text-[#12D9FF] cursor-pointer"
              >
                <LocateFixed className="w-4 h-4" />
                Use GPS Location
              </button>
            </div>

            {addresses.length > 0 && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`p-3 rounded-lg border cursor-pointer text-xs ${
                      selectedAddressId === addr.id
                        ? 'border-[#071B3A] bg-[#F5F7FA]'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="savedAddr"
                      className="mr-2"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                    />
                    <strong className="text-[#071B3A]">{addr.label}</strong>
                    <p className="mt-1 text-slate-600">{addr.addressLine}</p>
                    <p className="text-slate-500">
                      {addr.city}, {addr.postalCode}
                    </p>
                  </label>
                ))}
                <label
                  className={`p-3 rounded-lg border cursor-pointer text-xs flex items-center ${
                    selectedAddressId === 'new'
                      ? 'border-[#071B3A] bg-[#F5F7FA]'
                      : 'border-slate-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="savedAddr"
                    className="mr-2"
                    checked={selectedAddressId === 'new'}
                    onChange={() => setSelectedAddressId('new')}
                  />
                  <span className="font-semibold text-[#071B3A]">Add New Delivery Address</span>
                </label>
              </div>
            )}

            {selectedAddressId === 'new' && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-600 block mb-1">
                    House / Flat / Shop &amp; Street Address
                  </label>
                  <input
                    type="text"
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    placeholder="e.g. 14, Shivalik Residency, Motipura"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">
                    Postal Code
                  </label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Contact Mobile Number
                </label>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 98250 XXXXX"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Delivery Instructions
                </label>
                <input
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Call on arrival / leave at gate"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">2. Payment Method</h2>
            <p className="mt-1 text-xs text-slate-500">
              Online payments are verified strictly on the server via Razorpay signatures.
            </p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: 'cod', label: 'Cash on Delivery (COD)', sub: 'Pay cash or UPI on doorstep' },
                { id: 'upi', label: 'UPI (GPay / PhonePe / Paytm)', sub: 'Instant Razorpay UPI checkout' },
                { id: 'card', label: 'Debit / Credit Card', sub: 'Visa, Mastercard, RuPay' },
                { id: 'netbanking', label: 'Net Banking', sub: 'All major Indian banks' },
              ].map((m) => (
                <label
                  key={m.id}
                  className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-2.5 ${
                    paymentMethod === m.id
                      ? 'border-[#071B3A] bg-[#F5F7FA]'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="payMethod"
                    className="mt-1"
                    checked={paymentMethod === m.id}
                    onChange={() => setPaymentMethod(m.id as typeof paymentMethod)}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#071B3A]">{m.label}</p>
                    <p className="text-xs text-slate-500">{m.sub}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Order Items, Coupon & Totals */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-[#071B3A]">Order Summary</h2>

          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const unit =
                item.basePriceInr +
                item.variantDeltaInr +
                item.addons.reduce((s, a) => s + a.priceInr, 0);
              return (
                <div key={item.cartLineId} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#071B3A]">{item.name}</p>
                    {item.variantName && (
                      <p className="text-xs text-slate-500">{item.variantName}</p>
                    )}
                    {item.addons.length > 0 && (
                      <p className="text-xs text-slate-500">
                        + {item.addons.map((a) => a.name).join(', ')}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.cartLineId, -1)}
                        className="p-1 rounded border border-slate-200 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-bold tabular-nums px-1">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.cartLineId, 1)}
                        className="p-1 rounded border border-slate-200 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.cartLineId)}
                        className="ml-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <span className="text-sm font-bold text-[#071B3A] tabular-nums shrink-0">
                    ₹{unit * item.quantity}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Coupon Input */}
          <div className="pt-3 border-t border-slate-100">
            <div className="flex gap-2">
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Coupon code (e.g. TAQVION50)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono uppercase"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-semibold cursor-pointer"
              >
                Apply
              </button>
            </div>
            {couponError && <p className="mt-1.5 text-xs text-rose-600">{couponError}</p>}
            {appliedCoupon && (
              <p className="mt-1.5 text-xs text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {appliedCoupon.code} applied (–₹{appliedCoupon.discountInr})
              </p>
            )}
          </div>

          {/* Bill Breakdown */}
          <div className="pt-3 border-t border-slate-200 space-y-2 text-sm tabular-nums">
            <div className="flex justify-between text-slate-600">
              <span>Item Subtotal</span>
              <span>₹{subtotalInr}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery Fee</span>
              <span>₹{deliveryFeeInr}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>GST &amp; Taxes (5%)</span>
              <span>₹{taxInr}</span>
            </div>
            {discountInr > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Coupon Discount</span>
                <span>–₹{discountInr}</span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-bold text-[#071B3A]">
              <span>Grand Total</span>
              <span>₹{grandTotalInr}</span>
            </div>
          </div>

          {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

          <button
            type="button"
            disabled={submitting}
            onClick={handlePlaceOrder}
            className="w-full py-3.5 rounded-xl bg-[#12D9FF] text-[#071B3A] text-sm font-extrabold hover:bg-[#12D9FF]/90 transition-colors cursor-pointer disabled:opacity-60"
          >
            {!dbUser
              ? 'Sign In with Google to Place Order'
              : submitting
                ? 'Processing Order...'
                : paymentMethod === 'cod'
                  ? `Place COD Order · ₹${grandTotalInr}`
                  : `Pay ₹${grandTotalInr} via Razorpay`}
          </button>

          <p className="text-xs text-slate-500 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#071B3A]" />
            Protected by server-side totals &amp; OTP delivery confirmation
          </p>
        </div>
      </div>

      {/* Test Mode Razorpay Gateway Dialog */}
      {testPayDialog && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <p className="text-xs font-mono text-slate-500">Razorpay Test Mode Gateway</p>
            <h3 className="mt-1 font-display text-xl font-bold text-[#071B3A]">
              Authorize Payment · ₹{testPayDialog.amountInr}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Order <strong>{testPayDialog.orderNumber}</strong> is created in pending status.
              Confirming below verifies the test transaction on the backend before marking it paid.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setTestPayDialog(null);
                  clearCart();
                  navigate(`/orders/${testPayDialog.orderId}`);
                }}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Leave Pending / Fail
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={confirmTestRazorpayPayment}
                className="flex-1 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                {submitting ? 'Verifying...' : 'Verify & Complete Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
