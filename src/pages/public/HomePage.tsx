import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin, Search, ShieldCheck, Star, Tag } from 'lucide-react';
import { useCart } from '../../context/CartContext.tsx';
import { SafeFoodImage } from '../../components/SafeFoodImage.tsx';
import type { Coupon, DeliveryZone, Restaurant } from '../../types/taqvion.ts';

interface PopularDish {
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

interface CatalogData {
  restaurants: Restaurant[];
  cuisines: Array<{ id: number; name: string; slug: string }>;
  zones: DeliveryZone[];
  coupons: Coupon[];
  popularDishes: PopularDish[];
}

export const HomePage: React.FC = () => {
  const { selectedCity, setSelectedCity } = useCart();
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCuisine, setActiveCuisine] = useState('All');

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data: CatalogData) => {
        setCatalog(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const filteredRestaurants = useMemo(() => {
    const list = catalog?.restaurants ?? [];
    if (activeCuisine === 'All') return list.slice(0, 6);
    return list.filter((r) => r.cuisine.toLowerCase() === activeCuisine.toLowerCase());
  }, [catalog, activeCuisine]);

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
              <div className="flex items-center gap-2 px-3 py-2 border-b sm:border-b-0 sm:border-r border-slate-200 sm:w-56 shrink-0">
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
              <span>Razorpay UPI, Cards &amp; COD</span>
              <span aria-hidden="true">·</span>
              <span>OTP-Verified Live Delivery</span>
              <span aria-hidden="true">·</span>
              <span>0% Restaurant Commission</span>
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

      {/* Restaurants Showcase with Interactive Cuisine Filter */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#071B3A]">
              Popular Kitchens in {selectedCity.split(',')[0]}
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

        {/* Interactive Filter Tabs */}
        <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-2">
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
                    {rest.cuisine} · {rest.isVegOnly ? 'Pure Veg' : 'Veg & Non-Veg'} · {rest.city}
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

      {/* Popular Dishes & Today's Offers */}
      <section className="bg-white border-y border-slate-200/80 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#071B3A]">
                Signature Dishes &amp; Active Offers
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Handpicked bestsellers and verified platform promo codes ready at checkout.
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
            {(catalog?.popularDishes ?? []).slice(0, 4).map((dish) => (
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
                    {dish.restaurantName} · {dish.isVeg ? 'Veg' : 'Non-Veg'}
                  </p>
                  <h3 className="mt-1 text-sm font-bold text-[#071B3A] line-clamp-1">{dish.name}</h3>
                  <div className="mt-2 flex items-center justify-between tabular-nums">
                    <span className="text-sm font-bold text-[#071B3A]">
                      ₹{dish.discountPriceInr ?? dish.priceInr}
                      {dish.discountPriceInr && (
                        <span className="ml-1.5 text-xs font-normal text-slate-400 line-through">
                          ₹{dish.priceInr}
                        </span>
                      )}
                    </span>
                    <span className="text-xs font-semibold text-[#071B3A]">Order →</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {catalog?.coupons && catalog.coupons.length > 0 && (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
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
