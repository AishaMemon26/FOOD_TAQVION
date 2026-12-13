import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LocateFixed, MapPin, Search, ShieldCheck, Star, Tag } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { SafeFoodImage } from '../../components/SafeFoodImage.tsx';
import type { Coupon, DeliveryZone, Restaurant } from '../../types/taqvion.ts';

interface DishItem {
  id: number;
  restaurantId: number;
  restaurantName: string;
  restaurantSlug: string;
  name: string;
  description: string;
  priceInr: number;
  discountPriceInr: number | null;
  imageUrl: string;
  isVeg: boolean;
  categoryName: string;
  prepMinutes: number;
}

interface RecentOrderedItem {
  menuItemId: number | null;
  itemName: string;
  unitPriceInr: number;
  restaurantId: number;
  restaurantName: string;
  restaurantSlug: string;
  imageUrl: string;
  isVeg: boolean;
}

interface CatalogData {
  restaurants: Restaurant[];
  cuisines: Array<{ id: number; name: string; slug: string }>;
  categories: Array<{ id: number; name: string; slug: string }>;
  zones: DeliveryZone[];
  coupons: Coupon[];
  popularDishes: DishItem[];
  specialOffers: DishItem[];
  allDishes?: DishItem[];
  settings?: Record<string, string>;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const HomePage: React.FC = () => {
  const { dbUser } = useAuth();
  const { selectedCity, setSelectedCity } = useCart();
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [recentItems, setRecentItems] = useState<RecentOrderedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCuisine, setActiveCuisine] = useState('All');
  const [cravingFilter, setCravingFilter] = useState<'all' | 'under149' | 'express' | 'veg' | 'deals'>('all');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data: CatalogData) => {
        setCatalog(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!dbUser) {
      setRecentItems([]);
      return;
    }
    authFetch('/api/orders/recent-items')
      .then((r) => r.json())
      .then((d: { recentItems?: RecentOrderedItem[] }) => setRecentItems(d.recentItems ?? []))
      .catch(() => undefined);
  }, [dbUser]);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSelectedCity('Near My GPS Location');
      },
      () => undefined,
    );
  };

  const restaurantsWithDistance = useMemo(() => {
    const list = catalog?.restaurants ?? [];
    const baseLat = userCoords?.lat ?? 23.5969;
    const baseLng = userCoords?.lng ?? 72.963;
    const mapped = list.map((r) => ({
      ...r,
      distanceKm: haversineKm(baseLat, baseLng, r.lat, r.lng),
    }));
    if (userCoords) {
      mapped.sort((a, b) => a.distanceKm - b.distanceKm);
    }
    return mapped;
  }, [catalog, userCoords]);

  const filteredRestaurants = useMemo(() => {
    let list = restaurantsWithDistance;
    if (activeCuisine !== 'All') {
      list = list.filter((r) => r.cuisine.toLowerCase() === activeCuisine.toLowerCase());
    }
    if (cravingFilter === 'veg') {
      list = list.filter((r) => r.isVegOnly);
    } else if (cravingFilter === 'express') {
      list = list.filter((r) => r.avgPrepMinutes <= 22);
    } else if (cravingFilter === 'under149') {
      list = list.filter((r) => r.minOrderAmount <= 150);
    }
    return activeCuisine === 'All' && cravingFilter === 'all' ? list.slice(0, 6) : list;
  }, [restaurantsWithDistance, activeCuisine, cravingFilter]);

  const cravingDishes = useMemo(() => {
    const pool = catalog?.allDishes?.length
      ? catalog.allDishes
      : [...(catalog?.specialOffers ?? []), ...(catalog?.popularDishes ?? [])];
    const dedup = Array.from(new Map(pool.map((d) => [d.id, d])).values());
    if (cravingFilter === 'under149') {
      return dedup.filter((d) => (d.discountPriceInr ?? d.priceInr) <= 149);
    }
    if (cravingFilter === 'express') {
      return dedup.filter((d) => d.prepMinutes <= 20);
    }
    if (cravingFilter === 'veg') {
      return dedup.filter((d) => d.isVeg);
    }
    if (cravingFilter === 'deals') {
      return dedup.filter((d) => d.discountPriceInr !== null);
    }
    return (catalog?.specialOffers?.length ? catalog.specialOffers : dedup).slice(0, 4);
  }, [catalog, cravingFilter]);

  const topRated = useMemo(
    () => [...restaurantsWithDistance].sort((a, b) => b.rating - a.rating).slice(0, 3),
    [restaurantsWithDistance],
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/restaurants?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const cities = [
    'Himatnagar, Sabarkantha',
    'Motipura & NH-48, Himatnagar',
    'Idar, Sabarkantha',
    'Prantij & Talod, Sabarkantha',
    'Modasa, Aravalli',
    ...(userCoords ? ['Near My GPS Location'] : []),
  ];

  return (
    <div className="bg-[#F5F7FA]">
      {/* Hero Section */}
      <section className="bg-[#071B3A] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium tracking-wide text-[#12D9FF]">
              Himatnagar · Sabarkantha · Expanding Across India
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold leading-[1.15] tracking-tight [text-wrap:balance]">
              Fresh food from trusted local kitchens, delivered live.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-white/80 leading-relaxed max-w-xl">
              Order Kathiyawadi brass thalis, saffron dum biryani, wood-fired sourdough pizzas, and
              kulhad chai with transparent pricing and zero-commission restaurant partnerships.
            </p>

            {/* Location & Search Bar */}
            <form
              onSubmit={handleSearch}
              className="mt-7 bg-white rounded-xl p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-[#152238] shadow-lg"
            >
              <div className="flex items-center gap-2 px-3 py-2 border-b sm:border-b-0 sm:border-r border-slate-200 sm:w-60 shrink-0">
                <MapPin className="w-4 h-4 text-[#071B3A] shrink-0" />
                <select
                  aria-label="Select delivery city"
                  value={selectedCity}
                  onChange={(e) => setSelectedCity(e.target.value)}
                  className="w-full bg-transparent text-xs font-semibold text-[#071B3A] focus:outline-none truncate"
                >
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleUseGps}
                  title="Detect GPS Location"
                  aria-label="Detect GPS Location"
                  className="text-[#071B3A] hover:text-[#12D9FF] cursor-pointer shrink-0"
                >
                  <LocateFixed className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 flex items-center gap-2 px-3">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search biryani, Kathiyawadi thali, pizza, dosa..."
                  className="w-full py-2 text-sm bg-transparent text-[#152238] placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#12D9FF] text-[#071B3A] text-sm font-bold hover:bg-[#12D9FF]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Find Food
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-6 text-xs text-white/75">
              <span>Instant UPI QR, Cards &amp; COD</span>
              <span aria-hidden="true">·</span>
              <span>{catalog?.settings?.['cashback_percent'] ?? '5'}% TAQVION Coins Cashback</span>
              <span aria-hidden="true">·</span>
              <span>0% Restaurant Commission (Save ~28%)</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-64 sm:h-80 lg:h-full min-h-[290px] rounded-2xl overflow-hidden border border-white/10">
              <SafeFoodImage
                src="/src/assets/images/hero_taqvion_feast_1797004637114.jpg"
                alt="TAQVION FOOD signature Indian feast spread"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Recently Ordered Items (only shown when customer has order history) */}
      {recentItems.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-[#071B3A]">
              Recently Ordered Items
            </h2>
            <Link to="/orders" className="text-xs font-semibold text-[#071B3A] hover:underline">
              Order History →
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {recentItems.map((item, idx) => (
              <Link
                key={`${item.restaurantId}-${idx}`}
                to={`/restaurants/${item.restaurantSlug}`}
                className="bg-white rounded-xl border border-slate-200 p-3 hover:border-[#071B3A]/40 transition-colors"
              >
                <p className="text-xs text-slate-500 truncate">{item.restaurantName}</p>
                <p className="mt-1 text-sm font-bold text-[#071B3A] line-clamp-1">{item.itemName}</p>
                <p className="mt-1 text-xs font-semibold text-[#071B3A] tabular-nums">
                  ₹{item.unitPriceInr}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Restaurants Showcase with Interactive Cuisine Filter */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#071B3A]">
              {userCoords ? 'Nearby Kitchens Near You' : `Popular Kitchens in ${selectedCity.split(',')[0]}`}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Verified local restaurants with live kitchen acceptance and real-time tracking.
            </p>
          </div>

          <Link
            to="/restaurants"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#071B3A] hover:text-[#12D9FF] transition-colors whitespace-nowrap shrink-0"
          >
            View All Restaurants
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Smart Craving & Budget Filter Tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'All Kitchens' },
            { id: 'under149', label: 'Meals Under ₹149' },
            { id: 'express', label: 'Express ≤ 22 mins' },
            { id: 'veg', label: 'Pure Veg Kitchens' },
            { id: 'deals', label: 'Chef Flash Deals' },
          ].map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setCravingFilter(mode.id as typeof cravingFilter)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cravingFilter === mode.id
                  ? 'bg-[#12D9FF] text-[#071B3A]'
                  : 'bg-white text-[#152238] border border-slate-200 hover:border-[#071B3A]/40'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Interactive Cuisine Filter Tabs */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-2">
          {['All', ...(catalog?.cuisines.map((c) => c.name) ?? [])].map((cuisine) => (
            <button
              key={cuisine}
              type="button"
              onClick={() => setActiveCuisine(cuisine)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeCuisine === cuisine
                  ? 'bg-[#071B3A] text-white'
                  : 'bg-white text-[#152238] border border-slate-200 hover:border-[#071B3A]/40'
              }`}
            >
              {cuisine}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredRestaurants.map((rest) => (
              <Link
                key={rest.id}
                to={`/restaurants/${rest.slug}`}
                className="group bg-white rounded-xl border border-slate-200 overflow-hidden hover:-translate-y-0.5 hover:shadow-md transition-all"
              >
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                  <SafeFoodImage
                    src={rest.coverImageUrl}
                    alt={rest.name}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-bold text-[#071B3A] truncate">
                      {rest.name}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#071B3A] tabular-nums shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 truncate">
                    {rest.cuisine} · {rest.isVegOnly ? 'Pure Veg' : 'Veg & Non-Veg'} ·{' '}
                    {rest.distanceKm.toFixed(1)} km · 0% Commission Price
                  </p>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span>{rest.avgPrepMinutes}–{rest.avgPrepMinutes + 10} mins</span>
                    <span>₹{rest.deliveryFee} delivery · ₹{rest.minOrderAmount} min</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Top Rated & Today's Special Offers */}
      <section className="bg-white border-y border-slate-200/80 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#071B3A]">
                  {cravingFilter === 'under149'
                    ? 'Meals & Snacks Under ₹149'
                    : cravingFilter === 'express'
                      ? '20-Min Fast Prep Dishes'
                      : cravingFilter === 'veg'
                        ? 'Pure Veg Signature Dishes'
                        : "Today's Special Offers & Popular Dishes"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Direct restaurant menu pricing with 0% aggregator markup plus {catalog?.settings?.['cashback_percent'] ?? '5'}% coin cashback.
                </p>
              </div>
              <Link
                to="/offers"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#071B3A] hover:text-[#12D9FF] whitespace-nowrap shrink-0"
              >
                All Promo Codes
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {cravingDishes.slice(0, 4).map((dish) => {
                const effPrice = dish.discountPriceInr ?? dish.priceInr;
                const estAggregatorPrice = Math.round(effPrice * 1.28);
                return (
                  <Link
                    key={dish.id}
                    to={`/restaurants/${dish.restaurantSlug}`}
                    className="bg-[#F5F7FA] rounded-xl border border-slate-200 overflow-hidden hover:border-[#071B3A]/30 transition-colors"
                  >
                    <div className="aspect-[4/3] overflow-hidden">
                      <SafeFoodImage src={dish.imageUrl} alt={dish.name} />
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-slate-500 truncate">
                        {dish.restaurantName} · {dish.isVeg ? 'Veg' : 'Non-Veg'} · {dish.prepMinutes}m
                      </p>
                      <h3 className="mt-1 text-sm font-bold text-[#071B3A] line-clamp-1">
                        {dish.name}
                      </h3>
                      <div className="mt-2 flex items-center justify-between tabular-nums">
                        <span className="text-sm font-bold text-[#071B3A]">
                          ₹{effPrice}
                          <span className="ml-1.5 text-[11px] font-normal text-slate-400 line-through">
                            ₹{dish.discountPriceInr ? dish.priceInr : estAggregatorPrice}
                          </span>
                        </span>
                        <span className="text-xs font-semibold text-[#071B3A]">Order →</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          {topRated.length > 0 && (
            <div>
              <h2 className="font-display text-xl font-bold text-[#071B3A]">
                Top-Rated Kitchens in Sabarkantha
              </h2>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                {topRated.map((r) => (
                  <Link
                    key={r.id}
                    to={`/restaurants/${r.slug}`}
                    className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 flex items-center justify-between gap-3 hover:border-[#071B3A]/40"
                  >
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-[#071B3A] truncate">
                        {r.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {r.cuisine} · {r.reviewCount} reviews
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#071B3A] tabular-nums shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {r.rating.toFixed(1)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {catalog?.coupons && catalog.coupons.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {catalog.coupons.slice(0, 3).map((coupon) => (
                <div
                  key={coupon.id}
                  className="rounded-xl border border-slate-200 bg-[#F5F7FA] px-4 py-3.5 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-xs font-mono font-bold text-[#071B3A] tracking-wide">
                      {coupon.code}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[#152238]">{coupon.title}</p>
                    <p className="text-xs text-slate-500">{coupon.description}</p>
                  </div>
                  <Tag className="w-5 h-5 text-[#071B3A]/50 shrink-0" />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Partner With TAQVION FOOD */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-2xl bg-[#071B3A] text-white p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#12D9FF]">
              <ShieldCheck className="w-4 h-4" />
              Zero-Commission Subscription Model
            </div>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold [text-wrap:balance]">
              Run a restaurant or ride in Sabarkantha? Grow with TAQVION FOOD.
            </h2>
            <p className="mt-2 text-sm text-white/80 max-w-2xl leading-relaxed">
              Keep 100% of your menu revenue on simple monthly or yearly subscription plans starting
              at ₹999/month. Manage live kitchen orders, custom delivery staff, or connect with
              verified riders.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
            <Link
              to="/register/restaurant"
              className="px-5 py-3 rounded-lg bg-[#12D9FF] text-[#071B3A] text-sm font-bold text-center hover:bg-[#12D9FF]/90 transition-colors"
            >
              Register Your Restaurant
            </Link>
            <Link
              to="/register/delivery"
              className="px-5 py-3 rounded-lg border border-white/25 text-white text-sm font-semibold text-center hover:bg-white/10 transition-colors"
            >
              Join Delivery Fleet
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
