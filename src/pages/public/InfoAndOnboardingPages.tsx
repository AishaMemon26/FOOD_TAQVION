import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MessageSquare, ShieldCheck, Tag } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { Coupon, SubscriptionPlan } from '../../types/taqvion.ts';

export const OffersPage: React.FC = () => {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [copiedCode, setCopiedCode] = useState('');

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((d: { coupons: Coupon[] }) => setCoupons(d.coupons ?? []))
      .catch(() => undefined);
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="font-display text-3xl font-bold text-[#071B3A]">
        TAQVION FOOD Offers &amp; Promo Codes
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Apply any active code directly on the checkout screen across Himatnagar &amp; Sabarkantha.
      </p>

      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
        {coupons.map((c) => (
          <div
            key={c.id}
            className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-[#071B3A] tracking-wider">
                  {c.code}
                </span>
                <Tag className="w-4 h-4 text-[#071B3A]" />
              </div>
              <h2 className="mt-2 font-display text-lg font-bold text-[#071B3A]">{c.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{c.description}</p>
              <p className="mt-2 text-xs text-slate-500 tabular-nums">
                Minimum order ₹{c.minOrderInr} · Max discount ₹{c.maxDiscountInr}
              </p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(c.code);
                  setCopiedCode(c.code);
                }}
                className="px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                {copiedCode === c.code ? 'Copied Code' : 'Copy Code'}
              </button>
              <Link to="/restaurants" className="text-xs font-semibold text-[#071B3A] underline">
                Order Now
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const PartnerWithUsPage: React.FC = () => {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((d: { subscriptionPlans: SubscriptionPlan[] }) => setPlans(d.subscriptionPlans ?? []))
      .catch(() => undefined);
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="bg-[#071B3A] text-white rounded-2xl p-8 sm:p-10">
        <p className="text-xs font-semibold text-[#12D9FF]">TAQVION Partner Network</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold [text-wrap:balance]">
          Grow your restaurant or earn on every delivery across Sabarkantha.
        </h1>
        <p className="mt-3 text-sm text-white/80 max-w-2xl leading-relaxed">
          Unlike high-commission aggregators, TAQVION FOOD runs on transparent monthly and yearly
          restaurant subscriptions (0% default commission) and prompt delivery partner payouts.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/register/restaurant"
            className="px-5 py-3 rounded-lg bg-[#12D9FF] text-[#071B3A] text-sm font-bold"
          >
            Register Restaurant
          </Link>
          <Link
            to="/register/delivery"
            className="px-5 py-3 rounded-lg border border-white/25 text-white text-sm font-semibold"
          >
            Register as Delivery Partner
          </Link>
        </div>
      </div>

      <div>
        <h2 className="font-display text-2xl font-bold text-[#071B3A]">
          Restaurant Subscription Plans
        </h2>
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((p) => {
            let feats: string[] = [];
            try {
              feats = JSON.parse(p.featuresJson) as string[];
            } catch {
              feats = [];
            }
            return (
              <div
                key={p.id}
                className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase">{p.billingCycle}</p>
                  <h3 className="mt-1 font-display text-xl font-bold text-[#071B3A]">{p.name}</h3>
                  <p className="mt-3 font-display text-3xl font-extrabold text-[#071B3A] tabular-nums">
                    ₹{p.priceInr}
                    <span className="text-xs font-normal text-slate-500">
                      {' '}
                      / {p.durationDays} days
                    </span>
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-slate-600">
                    {feats.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#071B3A] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/register/restaurant"
                  className="mt-6 block text-center py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
                >
                  Apply with {p.name}
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const RestaurantRegistrationPage: React.FC = () => {
  const { dbUser, openAuthModal } = useAuth();
  const [apps, setApps] = useState<Array<{ id: number; restaurantName: string; status: string; rejectionReason: string }>>([]);
  const [form, setForm] = useState({
    restaurantName: '',
    ownerName: '',
    mobile: '',
    email: '',
    address: '',
    city: 'Himatnagar',
    district: 'Sabarkantha',
    postalCode: '383001',
    lat: '23.5969',
    lng: '72.9630',
    category: 'Family Dining',
    cuisine: 'Gujarati',
    openingHours: '10:00 AM - 11:00 PM',
    fssaiNumber: '',
    identityDocRef: '',
    bankAccountMask: '',
  });
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!dbUser) return;
    setForm((prev) => ({
      ...prev,
      ownerName: prev.ownerName || dbUser.fullName,
      email: prev.email || dbUser.email,
      mobile: prev.mobile || dbUser.phone,
    }));
    authFetch('/api/onboarding/status')
      .then((r) => r.json())
      .then((d: { restaurantApplications?: typeof apps }) => setApps(d.restaurantApplications ?? []))
      .catch(() => undefined);
  }, [dbUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    setStatusMsg('');
    const res = await authFetch('/api/onboarding/restaurant', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    const data = (await res.json()) as { error?: string; application?: (typeof apps)[0] };
    if (!res.ok) {
      setErrMsg(data.error || 'Submission failed.');
      return;
    }
    setStatusMsg('Application submitted for Super Admin verification.');
    if (data.application) setApps((prev) => [data.application!, ...prev]);
  };

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">
          Restaurant Partner Registration
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your Google business account to submit FSSAI and KYC onboarding details.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In to Apply
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071B3A]">
          Restaurant Onboarding Application
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Submitted documents remain private and are reviewed exclusively by TAQVION FOOD admins.
        </p>
      </div>

      {apps.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
          <h2 className="text-sm font-bold text-[#071B3A]">Your Submitted Applications</h2>
          {apps.map((a) => (
            <div key={a.id} className="text-xs flex items-center justify-between border-t border-slate-100 pt-2">
              <span className="font-semibold text-[#071B3A]">{a.restaurantName}</span>
              <span className="font-mono uppercase text-slate-600">
                {a.status} {a.rejectionReason ? `(${a.rejectionReason})` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {[
          { key: 'restaurantName', label: 'Restaurant Name *' },
          { key: 'ownerName', label: 'Owner Full Name *' },
          { key: 'mobile', label: 'Mobile Number *' },
          { key: 'email', label: 'Business Email *' },
          { key: 'address', label: 'Full Street Address *', span: true },
          { key: 'city', label: 'City *' },
          { key: 'district', label: 'District *' },
          { key: 'postalCode', label: 'Postal Code *' },
          { key: 'cuisine', label: 'Primary Cuisine *' },
          { key: 'category', label: 'Restaurant Category' },
          { key: 'openingHours', label: 'Opening Hours' },
          { key: 'fssaiNumber', label: 'FSSAI Registration Number *' },
          { key: 'identityDocRef', label: 'PAN / Aadhaar / Shop Act Reference' },
          { key: 'bankAccountMask', label: 'Settlement Bank / UPI Reference' },
        ].map((field) => (
          <div key={field.key} className={field.span ? 'sm:col-span-2' : ''}>
            <label className="text-xs font-semibold text-slate-600 block mb-1">{field.label}</label>
            <input
              type="text"
              value={form[field.key as keyof typeof form]}
              onChange={(e) => setForm((p) => ({ ...p, [field.key]: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
          </div>
        ))}

        <div className="sm:col-span-2 flex items-center justify-between pt-2">
          <div>
            {errMsg && <p className="text-xs text-rose-600 font-medium">{errMsg}</p>}
            {statusMsg && <p className="text-xs text-emerald-700 font-medium">{statusMsg}</p>}
          </div>
          <button
            type="submit"
            className="px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
          >
            Submit for Approval
          </button>
        </div>
      </form>
    </div>
  );
};

export const DeliveryRegistrationPage: React.FC = () => {
  const { dbUser, openAuthModal } = useAuth();
  const [existing, setExisting] = useState<Array<{ id: number; fullName: string; approvalStatus: string }>>([]);
  const [form, setForm] = useState({
    fullName: '',
    mobile: '',
    email: '',
    address: '',
    vehicleType: 'Two-Wheeler',
    vehicleNumber: '',
    licenseNumber: '',
    emergencyContact: '',
    bankAccountMask: '',
    zoneName: 'Himatnagar Central',
  });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!dbUser) return;
    setForm((p) => ({
      ...p,
      fullName: p.fullName || dbUser.fullName,
      email: p.email || dbUser.email,
      mobile: p.mobile || dbUser.phone,
    }));
    authFetch('/api/onboarding/status')
      .then((r) => r.json())
      .then((d: { deliveryApplications?: typeof existing }) => setExisting(d.deliveryApplications ?? []))
      .catch(() => undefined);
  }, [dbUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const res = await authFetch('/api/onboarding/delivery', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    const data = (await res.json()) as { error?: string; partner?: (typeof existing)[0] };
    if (!res.ok) {
      setErr(data.error || 'Could not submit application.');
      return;
    }
    setMsg('Delivery partner application submitted. Admin review pending.');
    if (data.partner) setExisting([data.partner]);
  };

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">
          Delivery Partner Registration
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with Google to submit your driving licence and vehicle registration for approval.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In to Apply
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <h1 className="font-display text-3xl font-bold text-[#071B3A]">
        Delivery Partner Application
      </h1>

      {existing.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-sm font-bold text-[#071B3A]">
            Application Status: <span className="uppercase">{existing[0].approvalStatus}</span>
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {[
          { key: 'fullName', label: 'Full Name *' },
          { key: 'mobile', label: 'Mobile Number *' },
          { key: 'email', label: 'Email *' },
          { key: 'address', label: 'Residential Address' },
          { key: 'vehicleType', label: 'Vehicle Type (Two-Wheeler / EV Scooter)' },
          { key: 'vehicleNumber', label: 'Vehicle Registration Number *' },
          { key: 'licenseNumber', label: 'Driving Licence Number *' },
          { key: 'emergencyContact', label: 'Emergency Contact Number' },
          { key: 'zoneName', label: 'Preferred Delivery Zone' },
          { key: 'bankAccountMask', label: 'Payout Bank / UPI ID' },
        ].map((f) => (
          <div key={f.key}>
            <label className="text-xs font-semibold text-slate-600 block mb-1">{f.label}</label>
            <input
              type="text"
              value={form[f.key as keyof typeof form]}
              onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
          </div>
        ))}

        <div className="sm:col-span-2 flex items-center justify-between pt-2">
          <div>
            {err && <p className="text-xs text-rose-600">{err}</p>}
            {msg && <p className="text-xs text-emerald-700">{msg}</p>}
          </div>
          <button
            type="submit"
            className="px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
          >
            Submit Partner Application
          </button>
        </div>
      </form>
    </div>
  );
};

export const SupportPage: React.FC = () => {
  const { dbUser, openAuthModal } = useAuth();
  const [tickets, setTickets] = useState<Array<{ id: number; subject: string; status: string; adminReply: string; createdAt: string }>>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Order Issue');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!dbUser) return;
    authFetch('/api/support-tickets')
      .then((r) => r.json())
      .then((d: { tickets?: typeof tickets }) => setTickets(d.tickets ?? []))
      .catch(() => undefined);
  }, [dbUser]);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    const res = await authFetch('/api/support-tickets', {
      method: 'POST',
      body: JSON.stringify({ subject, category, message }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ticket: (typeof tickets)[0] };
      setTickets((prev) => [data.ticket, ...prev]);
      setSubject('');
      setMessage('');
      setSent(true);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071B3A]">Help &amp; Support</h1>
        <p className="mt-1 text-sm text-slate-600">
          Direct assistance for customer orders, refunds, and partner onboarding in Gujarat.
        </p>
      </div>

      {!dbUser ? (
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <p className="text-sm text-slate-600">Sign in to open or track support tickets.</p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 px-5 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={submitTicket}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-3"
          >
            <h2 className="font-display text-lg font-bold text-[#071B3A] flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              Open a Support Ticket
            </h2>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            >
              <option value="Order Issue">Order Issue</option>
              <option value="Payment / Refund">Payment / Refund</option>
              <option value="Partner Onboarding">Partner Onboarding</option>
              <option value="Account Help">Account Help</option>
            </select>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your issue or order number..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
            {sent && <p className="text-xs text-emerald-700 font-medium">Ticket submitted.</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
            >
              Submit Ticket
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">Your Tickets</h2>
            {tickets.length === 0 ? (
              <p className="text-sm text-slate-500">No support tickets opened.</p>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-[#071B3A]">
                    <span>{t.subject}</span>
                    <span className="uppercase">{t.status}</span>
                  </div>
                  {t.adminReply && (
                    <p className="text-slate-600 bg-[#F5F7FA] p-2 rounded">
                      <strong>Support Reply:</strong> {t.adminReply}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const StaticInfoPage: React.FC<{ page: 'about' | 'contact' | 'privacy' | 'terms' | 'refund' }> = ({
  page,
}) => {
  const content: Record<typeof page, { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }> = {
    about: {
      title: 'About TAQVION FOOD',
      subtitle: 'Built in Himatnagar & Sabarkantha to empower local kitchens across India.',
      sections: [
        {
          heading: 'Our Zero-Commission Mission',
          body: 'TAQVION FOOD replaces steep per-order commissions with predictable monthly and yearly subscription plans so local restaurants keep 100% of their food earnings.',
        },
        {
          heading: 'Four-Panel Unified Infrastructure',
          body: 'Customers, Restaurant Owners, Delivery Partners, and Platform Administrators collaborate on a single real-time backend with OTP-verified deliveries and server-side payment reconciliation.',
        },
      ],
    },
    contact: {
      title: 'Contact TAQVION FOOD',
      subtitle: 'Regional Operations Hub — Himatnagar, Sabarkantha, Gujarat 383001',
      sections: [
        {
          heading: 'Customer & Partner Desk',
          body: 'WhatsApp & Support Helpline: +91 98250 11223 · Email: support@taqvionfood.in · Operating Hours: 08:00 AM – 11:30 PM IST.',
        },
        {
          heading: 'Office Address',
          body: 'Motipura Circle Commercial Complex, NH-48, Himatnagar, Sabarkantha, Gujarat 383001.',
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      subtitle: 'How TAQVION FOOD safeguards customer, restaurant, and rider records.',
      sections: [
        {
          heading: 'Data Isolation & Access Controls',
          body: 'Personal addresses, mobile numbers, KYC documents, and live GPS coordinates are restricted strictly to authorized order participants and verified administrators.',
        },
        {
          heading: 'Payment Security',
          body: 'Online payments are processed through Razorpay with server-side HMAC signature verification. TAQVION FOOD never stores raw card numbers or UPI PINs.',
        },
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      subtitle: 'Platform governance for customers, restaurants, and delivery partners.',
      sections: [
        {
          heading: 'Order Accuracy & OTP Delivery',
          body: 'Every completed delivery requires verification of the 4-digit customer OTP. Cash on Delivery orders are reconciled against partner collections.',
        },
        {
          heading: 'Restaurant Subscriptions',
          body: 'Partner listings operate under active monthly, yearly, or enterprise plans. Expired subscriptions enter an admin-configured grace period without deleting historical order data.',
        },
      ],
    },
    refund: {
      title: 'Cancellation & Refund Policy',
      subtitle: 'Fair, transparent cancellation and gateway refund processing.',
      sections: [
        {
          heading: 'Order Cancellation Window',
          body: 'Customers may cancel directly before kitchen preparation begins. Once preparation starts, cancellations require support review.',
        },
        {
          heading: 'Refund Settlement',
          body: 'Approved refunds for online Razorpay payments are initiated to the original UPI, card, or bank source within 3–5 business days.',
        },
      ],
    },
  };

  const doc = content[page];
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#071B3A]">
        <ShieldCheck className="w-4 h-4 text-[#12D9FF]" />
        TAQVION FOOD Official Documentation
      </div>
      <h1 className="font-display text-3xl font-bold text-[#071B3A]">{doc.title}</h1>
      <p className="text-sm text-slate-600">{doc.subtitle}</p>
      <div className="space-y-4">
        {doc.sections.map((s) => (
          <div key={s.heading} className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">{s.heading}</h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{s.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
