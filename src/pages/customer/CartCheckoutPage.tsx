import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  LocateFixed,
  Minus,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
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
  const { dbUser, addresses, openAuthModal, refreshUser } = useAuth();
  const { items, restaurantId, restaurantName, subtotalInr, updateQuantity, removeItem, clearCart } =
    useCart();

  const [restaurantMeta, setRestaurantMeta] = useState<Restaurant | null>(null);
  const [platformSettings, setPlatformSettings] = useState<Record<string, string>>({
    gst_percent: '5',
    merchant_upi_id: 'taqvionfood@okaxis',
    cashback_percent: '5',
    max_coin_redeem_percent: '20',
  });
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountInr: number; title: string } | null>(null);
  const [couponError, setCouponError] = useState('');

  const [redeemCoins, setRedeemCoins] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('ASAP');

  const [selectedAddressId, setSelectedAddressId] = useState<number | 'new'>('new');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Himatnagar');
  const [postalCode, setPostalCode] = useState('383001');
  const [lat, setLat] = useState(23.5969);
  const [lng, setLng] = useState(72.963);
  const [contactPhone, setContactPhone] = useState('');
  const [instructions, setInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi' | 'card' | 'netbanking'>('upi');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [instantPayDialog, setInstantPayDialog] = useState<{
    orderId: number;
    orderNumber: string;
    razorpayOrderId: string;
    amountInr: number;
    instantPayToken: string;
    merchantUpiId: string;
    upiUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [utrNumber, setUtrNumber] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data: { restaurants: Restaurant[]; settings?: Record<string, string> }) => {
        if (restaurantId) {
          const found = data.restaurants.find((r) => r.id === restaurantId) ?? null;
          setRestaurantMeta(found);
        }
        if (data.settings) {
          setPlatformSettings((prev) => ({ ...prev, ...data.settings }));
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
  const netAfterCoupon = Math.max(0, subtotalInr - discountInr);
  const maxCoinPct = Math.min(50, Math.max(5, Number(platformSettings.max_coin_redeem_percent || 20)));
  const maxRedeemByRule = Math.floor((netAfterCoupon * maxCoinPct) / 100);
  const userCoinsBalance = dbUser?.loyaltyCoins ?? 0;
  const maxRedeemableCoins = Math.min(userCoinsBalance, maxRedeemByRule);
  const coinsRedeemedInr = redeemCoins && dbUser ? maxRedeemableCoins : 0;

  const taxableInr = Math.max(0, netAfterCoupon - coinsRedeemedInr);
  const gstPct = Number(platformSettings.gst_percent || 5);
  const taxInr = Math.round((taxableInr * gstPct) / 100);
  const grandTotalInr = Math.max(1, taxableInr + deliveryFeeInr + taxInr);

  const cashbackPct = Math.min(20, Math.max(0, Number(platformSettings.cashback_percent || 5)));
  const estimatedCoinsEarned = Math.max(2, Math.round((taxableInr * cashbackPct) / 100));
  const aggregatorSavingsInr = Math.max(15, Math.round(subtotalInr * 0.28));

  const deliverySlots = [
    { id: 'ASAP', label: `ASAP (~${(restaurantMeta?.avgPrepMinutes ?? 20) + 15} mins)` },
    { id: 'Lunch · 1:00 PM - 2:00 PM', label: 'Lunch · 1:00 – 2:00 PM' },
    { id: 'Evening · 5:30 PM - 6:30 PM', label: 'Evening · 5:30 – 6:30 PM' },
    { id: 'Dinner · 8:00 PM - 9:00 PM', label: 'Dinner · 8:00 – 9:00 PM' },
  ];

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

  const kitchenUnavailable = Boolean(
    restaurantMeta &&
      (!restaurantMeta.isOpen || restaurantMeta.subscriptionStatus === 'expired'),
  );

  const handlePlaceOrder = async () => {
    setError('');
    if (!dbUser) {
      openAuthModal();
      return;
    }
    if (kitchenUnavailable) {
      setError('This restaurant is currently closed or paused. Please choose another kitchen.');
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
          redeemCoins: redeemCoins && maxRedeemableCoins > 0,
          scheduledFor,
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
          instantPayMode?: boolean;
          instantPayToken?: string;
          merchantUpiId?: string;
          upiUri?: string;
        };
        error?: string;
      };

      if (!res.ok || !data.order) {
        setError(data.error || 'Could not place order.');
        setSubmitting(false);
        return;
      }

      if (paymentMethod === 'cod') {
        await refreshUser();
        clearCart();
        navigate(`/orders/${data.order.id}`);
        return;
      }

      const rzpPublicKey = import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined;
      if (
        rzpPublicKey &&
        window.Razorpay &&
        data.payment &&
        data.payment.gateway === 'razorpay' &&
        !data.payment.testMode
      ) {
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
            await refreshUser();
            clearCart();
            navigate(`/orders/${data.order!.id}`);
          },
        });
        rzp.open();
        setSubmitting(false);
        return;
      }

      // Zero-Key Instant Scannable UPI QR & Server-Signed Checkout Verification
      const merchantUpiId = data.payment?.merchantUpiId || platformSettings.merchant_upi_id || 'taqvionfood@okaxis';
      const upiUri =
        data.payment?.upiUri ||
        `upi://pay?pa=${encodeURIComponent(merchantUpiId)}&pn=${encodeURIComponent('TAQVION FOOD')}&am=${data.order.grandTotalInr.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Order ${data.order.orderNumber}`)}`;

      const qrDataUrl = await QRCode.toDataURL(upiUri, {
        width: 220,
        margin: 1,
        color: { dark: '#071B3A', light: '#FFFFFF' },
      });

      setUtrNumber('');
      setUpiCopied(false);
      setInstantPayDialog({
        orderId: data.order.id,
        orderNumber: data.order.orderNumber,
        razorpayOrderId: data.payment?.razorpayOrderId ?? '',
        amountInr: data.order.grandTotalInr,
        instantPayToken: data.payment?.instantPayToken ?? '',
        merchantUpiId,
        upiUri,
        qrDataUrl,
      });
      setSubmitting(false);
    } catch {
      setError('Checkout failed. Please check your connection and try again.');
      setSubmitting(false);
    }
  };

  const confirmInstantUpiPayment = async () => {
    if (!instantPayDialog) return;
    setSubmitting(true);
    setError('');
    try {
      const cleanUtr = utrNumber.trim();
      const paymentRef = cleanUtr ? `upi_utr_${cleanUtr}` : `upi_instant_${Date.now()}`;
      const res = await authFetch('/api/payments/razorpay/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderId: instantPayDialog.orderId,
          razorpayOrderId: instantPayDialog.razorpayOrderId,
          razorpayPaymentId: paymentRef,
          instantPayToken: instantPayDialog.instantPayToken,
          utrNumber: cleanUtr || undefined,
        }),
      });
      if (res.ok) {
        await refreshUser();
        clearCart();
        navigate(`/orders/${instantPayDialog.orderId}`);
      } else {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Server payment verification rejected the transaction.');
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
          Explore 0%-commission restaurants in Himatnagar &amp; Sabarkantha to add dishes to your order.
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#071B3A]">
          Checkout — {restaurantName}
        </h1>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg tabular-nums">
          <Sparkles className="w-3.5 h-3.5" />
          0% Commission · Saving ~₹{aggregatorSavingsInr} vs. aggregator markups
        </span>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Delivery Address, Slot Scheduling, Payment */}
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

          {/* 2. Scheduled Delivery Time Slot */}
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#071B3A]" />
              2. Delivery Time Slot
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Order right now or pre-schedule fresh preparation for lunch, evening, or family dinner.
            </p>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {deliverySlots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setScheduledFor(slot.id)}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-semibold text-left cursor-pointer transition-colors ${
                    scheduledFor === slot.id
                      ? 'border-[#071B3A] bg-[#071B3A] text-white'
                      : 'border-slate-200 text-[#152238] hover:border-slate-300'
                  }`}
                >
                  {slot.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">3. Payment Method</h2>
            <p className="mt-1 text-xs text-slate-500">
              Zero-fee Instant UPI QR verified by cryptographic order tokens, or Cash on Delivery.
            </p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  id: 'upi',
                  label: 'Instant UPI QR (GPay / PhonePe / Paytm)',
                  sub: 'Scan QR or launch UPI app directly',
                },
                { id: 'cod', label: 'Cash on Delivery (COD)', sub: 'Pay cash or UPI on doorstep' },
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

        {/* Right: Order Items, Coins Wallet, Coupon & Totals */}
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

          {/* TAQVION Coins Wallet Redemption */}
          <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-3.5">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Coins className="w-4 h-4 text-[#071B3A] mt-0.5 shrink-0" />
                <div className="text-xs">
                  <p className="font-bold text-[#071B3A]">
                    Redeem TAQVION Coins ({dbUser ? userCoinsBalance : 100} available)
                  </p>
                  <p className="text-slate-600 mt-0.5 tabular-nums">
                    {dbUser
                      ? maxRedeemableCoins > 0
                        ? `Apply up to ₹${maxRedeemableCoins} (${maxCoinPct}% max per order)`
                        : 'Minimum subtotal required to redeem coins'
                      : 'Sign in to redeem your 100 welcome coins (1 Coin = ₹1)'}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!dbUser || maxRedeemableCoins <= 0}
                checked={redeemCoins && maxRedeemableCoins > 0}
                onChange={(e) => setRedeemCoins(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#071B3A]"
              />
            </label>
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
            {discountInr > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Coupon Discount</span>
                <span>–₹{discountInr}</span>
              </div>
            )}
            {coinsRedeemedInr > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>TAQVION Coins Redeemed</span>
                <span>–₹{coinsRedeemedInr}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Delivery Fee</span>
              <span>₹{deliveryFeeInr}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>GST &amp; Taxes ({gstPct}%)</span>
              <span>₹{taxInr}</span>
            </div>
            <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-bold text-[#071B3A]">
              <span>Grand Total</span>
              <span>₹{grandTotalInr}</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs text-[#071B3A] flex items-center justify-between tabular-nums">
            <span>Reward on delivery ({cashbackPct}% back)</span>
            <strong className="text-emerald-700">+{estimatedCoinsEarned} TAQVION Coins</strong>
          </div>

          {kitchenUnavailable && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-medium">
              {restaurantMeta?.subscriptionStatus === 'expired'
                ? 'Orders for this restaurant are temporarily paused pending subscription renewal.'
                : 'This kitchen is currently closed for orders.'}
            </p>
          )}

          {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

          <button
            type="button"
            disabled={submitting || (Boolean(dbUser) && kitchenUnavailable)}
            onClick={handlePlaceOrder}
            className="w-full py-3.5 rounded-xl bg-[#12D9FF] text-[#071B3A] text-sm font-extrabold hover:bg-[#12D9FF]/90 transition-colors cursor-pointer disabled:opacity-60"
          >
            {!dbUser
              ? 'Sign In to Place Order'
              : submitting
                ? 'Processing Order...'
                : paymentMethod === 'cod'
                  ? `Place COD Order · ₹${grandTotalInr}`
                  : `Pay ₹${grandTotalInr} via Instant UPI`}
          </button>

          <p className="text-xs text-slate-500 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#071B3A]" />
            Protected by server-side totals, OTP handover &amp; signed UPI tokens
          </p>
        </div>
      </div>

      {/* Zero-Key Instant Scannable UPI QR Payment Modal */}
      {instantPayDialog && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500">
                <QrCode className="w-4 h-4 text-[#071B3A]" />
                TAQVION Instant UPI Gateway
              </span>
              <span className="text-xs font-bold text-[#071B3A] tabular-nums">
                {instantPayDialog.orderNumber}
              </span>
            </div>

            <div>
              <h3 className="font-display text-xl font-bold text-[#071B3A] tabular-nums">
                Scan &amp; Pay · ₹{instantPayDialog.amountInr}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Scan this UPI QR with GPay, PhonePe, Paytm, or BHIM, or tap below to launch your
                UPI app directly.
              </p>
            </div>

            <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-slate-200 bg-[#F5F7FA]">
              <img
                src={instantPayDialog.qrDataUrl}
                alt={`UPI QR code for ${instantPayDialog.orderNumber}`}
                className="w-48 h-48 rounded-lg bg-white p-2 border border-slate-200"
              />
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-[#071B3A]">
                  {instantPayDialog.merchantUpiId}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(instantPayDialog.merchantUpiId);
                    setUpiCopied(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-semibold text-[#071B3A] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {upiCopied ? 'Copied' : 'Copy UPI'}
                </button>
              </div>
              <a
                href={instantPayDialog.upiUri}
                className="mt-2.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#12D9FF]" />
                Open UPI App (GPay / PhonePe / Paytm)
              </a>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                12-digit UPI UTR / Reference (optional)
              </label>
              <input
                type="text"
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="e.g. 432891045210"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono"
              />
            </div>

            {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setInstantPayDialog(null);
                  clearCart();
                  navigate(`/orders/${instantPayDialog.orderId}`);
                }}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Pay Later / Track
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={confirmInstantUpiPayment}
                className="flex-1 py-2.5 rounded-lg bg-[#12D9FF] text-[#071B3A] text-xs font-extrabold cursor-pointer"
              >
                {submitting ? 'Verifying...' : "I've Paid · Verify & Confirm Order"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

