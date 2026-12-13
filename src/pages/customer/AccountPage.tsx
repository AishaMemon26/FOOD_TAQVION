import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Coins, Heart, LogOut, MapPin, Plus, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import {
  areLiveAlertsEnabled,
  playOrderChime,
  requestBrowserAlertPermission,
  setLiveAlertsEnabled,
} from '../../lib/liveAlerts.ts';
import type { Restaurant } from '../../types/taqvion.ts';

export const AccountPage: React.FC = () => {
  const {
    dbUser,
    addresses,
    favoriteRestaurantIds,
    notifications,
    openAuthModal,
    logout,
    refreshUser,
  } = useAuth();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState('');

  const [newLabel, setNewLabel] = useState('Home');
  const [newAddress, setNewAddress] = useState('');
  const [newCity, setNewCity] = useState('Himatnagar');
  const [newPostal, setNewPostal] = useState('383001');
  const [allRestaurants, setAllRestaurants] = useState<Restaurant[]>([]);
  const [alertsOn, setAlertsOn] = useState(() => areLiveAlertsEnabled());

  useEffect(() => {
    if (dbUser) {
      setFullName(dbUser.fullName);
      setPhone(dbUser.phone);
    }
  }, [dbUser]);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((d: { restaurants: Restaurant[] }) => setAllRestaurants(d.restaurants ?? []))
      .catch(() => undefined);
  }, []);

  if (!dbUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">Your TAQVION Account</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with Google, Email/Password, or Mobile OTP to manage delivery addresses, favorite
          kitchens, TAQVION Coins, notifications, and role portals.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-6 px-6 py-3 rounded-lg bg-[#071B3A] text-white text-sm font-bold cursor-pointer"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSaved('');
    await authFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName, phone }),
    });
    await refreshUser();
    setSavingProfile(false);
    setProfileSaved('Profile saved.');
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAddress.trim()) return;
    await authFetch('/api/addresses', {
      method: 'POST',
      body: JSON.stringify({
        label: newLabel,
        addressLine: newAddress.trim(),
        city: newCity,
        postalCode: newPostal,
        isDefault: addresses.length === 0,
      }),
    });
    setNewAddress('');
    await refreshUser();
  };

  const handleDeleteAddress = async (id: number) => {
    await authFetch(`/api/addresses/${id}`, { method: 'DELETE' });
    await refreshUser();
  };

  const markNotificationRead = async (id: number) => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await refreshUser();
  };

  const handleToggleAlerts = async () => {
    if (alertsOn) {
      setLiveAlertsEnabled(false);
      setAlertsOn(false);
    } else {
      await requestBrowserAlertPermission();
      setLiveAlertsEnabled(true);
      setAlertsOn(true);
      playOrderChime();
    }
  };

  const favoriteRestaurants = allRestaurants.filter((r) => favoriteRestaurantIds.includes(r.id));
  const coinsBalance = dbUser.loyaltyCoins ?? 100;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Signed in as {dbUser.email} · Role: {dbUser.role.replaceAll('_', ' ')}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#071B3A] flex flex-wrap items-center gap-2">
            {dbUser.fullName}
            {dbUser.isFounderVerified && (
              <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-[#071B3A] text-[#12D9FF]">
                Verified Founder {dbUser.mfaEnrolled ? '· MFA' : ''}
              </span>
            )}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['founder', 'super_admin', 'admin'].includes(dbUser.role) && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold"
            >
              <Shield className="w-3.5 h-3.5 text-[#12D9FF]" />
              {dbUser.role === 'founder' || dbUser.isFounderVerified
                ? 'Founder Control Center'
                : 'Super Admin Panel'}
            </Link>
          )}
          {['restaurant_owner', 'restaurant_staff', 'founder', 'super_admin', 'admin'].includes(dbUser.role) && (
            <Link
              to="/restaurant-panel"
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A]"
            >
              Restaurant Panel
            </Link>
          )}
          {['delivery_partner', 'founder', 'super_admin', 'admin'].includes(dbUser.role) && (
            <Link
              to="/delivery-panel"
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A]"
            >
              Delivery Panel
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>

      {/* TAQVION Coins & Fair-Price Rewards Wallet */}
      <div className="bg-[#071B3A] text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-white/10">
            <Coins className="w-6 h-6 text-[#12D9FF]" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#12D9FF]">TAQVION Rewards Wallet</p>
            <h2 className="font-display text-2xl font-bold tabular-nums mt-0.5">
              {coinsBalance} Coins <span className="text-sm font-normal text-white/75">(= ₹{coinsBalance} checkout value)</span>
            </h2>
            <p className="text-xs text-white/75 mt-1">
              Earn 5% automatic cashback on every delivered order and redeem up to 20% at checkout.
            </p>
          </div>
        </div>
        <Link
          to="/restaurants"
          className="px-4 py-2.5 rounded-lg bg-[#12D9FF] text-[#071B3A] text-xs font-extrabold shrink-0 text-center"
        >
          Order &amp; Redeem Coins
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile & Saved Addresses */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#071B3A]">Profile Details</h2>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98250 XXXXX"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-emerald-700 font-medium">{profileSaved}</span>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#071B3A] flex items-center gap-2">
              <MapPin className="w-4 h-4" />
              Saved Delivery Addresses
            </h2>
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="p-3 rounded-lg border border-slate-200 flex items-start justify-between gap-3 text-xs"
              >
                <div>
                  <strong className="text-[#071B3A]">{addr.label}</strong>
                  <p className="text-slate-600 mt-0.5">{addr.addressLine}</p>
                  <p className="text-slate-500">
                    {addr.city}, {addr.postalCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAddress(addr.id)}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  aria-label="Delete address"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <form onSubmit={handleAddAddress} className="pt-3 border-t border-slate-100 space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                >
                  <option value="Home">Home</option>
                  <option value="Work">Work</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  type="text"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="City"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  value={newPostal}
                  onChange={(e) => setNewPostal(e.target.value)}
                  placeholder="PIN"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Add street / society / landmark..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Favorites & Notifications */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A] flex items-center gap-2">
              <Heart className="w-4 h-4 text-rose-500" />
              Favorite Restaurants ({favoriteRestaurants.length})
            </h2>
            {favoriteRestaurants.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Save kitchens from any restaurant page for quick access.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {favoriteRestaurants.map((r) => (
                  <Link
                    key={r.id}
                    to={`/restaurants/${r.slug}`}
                    className="block p-3 rounded-lg border border-slate-200 hover:bg-[#F5F7FA] text-sm font-semibold text-[#071B3A]"
                  >
                    {r.name}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      · {r.cuisine} · {r.city}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#071B3A] flex items-center gap-2">
                <Bell className="w-4 h-4" />
                Notifications ({notifications.filter((n) => !n.isRead).length} unread)
              </h2>
              <button
                type="button"
                onClick={handleToggleAlerts}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  alertsOn
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {alertsOn ? 'Sound & Push Alerts: On' : 'Enable Live Alerts'}
              </button>
            </div>
            <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="text-sm text-slate-500">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 rounded-lg border text-xs ${
                      n.isRead ? 'border-slate-100 bg-white' : 'border-[#12D9FF]/60 bg-[#F5F7FA]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-[#071B3A]">{n.title}</strong>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => markNotificationRead(n.id)}
                          className="text-[11px] font-semibold text-[#071B3A] underline cursor-pointer shrink-0"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-slate-600">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
