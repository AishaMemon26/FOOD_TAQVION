import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Heart, LocateFixed, Search, SlidersHorizontal, Star } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { SafeFoodImage } from '../../components/SafeFoodImage.tsx';
import type { Restaurant } from '../../types/taqvion.ts';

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

export const RestaurantsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { dbUser, favoriteRestaurantIds, refreshUser, openAuthModal } = useAuth();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [fastOnly, setFastOnly] = useState(false);
  const [minRating, setMinRating] = useState(0);
  const [maxFee, setMaxFee] = useState(100);
  const [maxMinOrder, setMaxMinOrder] = useState(500);
  const [sortBy, setSortBy] = useState<'rating' | 'nearest' | 'deliveryFee'>('rating');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data: { restaurants: Restaurant[]; cuisines: Array<{ name: string }> }) => {
        setRestaurants(data.restaurants ?? []);
        setCuisines(data.cuisines?.map((c) => c.name) ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('nearest');
      },
      () => undefined,
    );
  };

  const handleToggleFavorite = async (e: React.MouseEvent, restaurantId: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dbUser) {
      openAuthModal();
      return;
    }
    await authFetch('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ restaurantId }),
    });
    await refreshUser();
  };

  const filtered = useMemo(() => {
    const baseLat = userCoords?.lat ?? 23.5969;
    const baseLng = userCoords?.lng ?? 72.963;

    return restaurants
      .map((r) => ({
        ...r,
        distanceKm: haversineKm(baseLat, baseLng, r.lat, r.lng),
      }))
      .filter((r) => {
        if (vegOnly && !r.isVegOnly) return false;
        if (openOnly && !r.isOpen) return false;
        if (fastOnly && r.avgPrepMinutes > 22) return false;
        if (r.rating < minRating) return false;
        if (r.deliveryFee > maxFee) return false;
        if (r.minOrderAmount > maxMinOrder) return false;
        if (selectedCuisine !== 'All' && r.cuisine.toLowerCase() !== selectedCuisine.toLowerCase()) {
          return false;
        }
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          const hay = `${r.name} ${r.cuisine} ${r.category} ${r.city} ${r.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'nearest') return a.distanceKm - b.distanceKm;
        if (sortBy === 'deliveryFee') return a.deliveryFee - b.deliveryFee;
        return b.rating - a.rating;
      });
  }, [
    restaurants,
    vegOnly,
    openOnly,
    fastOnly,
    minRating,
    maxFee,
    maxMinOrder,
    selectedCuisine,
    query,
    sortBy,
    userCoords,
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#071B3A]">
            Restaurants in Himatnagar &amp; Sabarkantha
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse verified kitchens, compare GPS distances, and filter by diet, price, or rating.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleLocateMe}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#071B3A] cursor-pointer hover:border-[#071B3A]"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {userCoords ? 'GPS Active (Sorted Near You)' : 'Sort Near Me (GPS)'}
          </button>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {filtered.length} of {restaurants.length} kitchens
          </span>
        </div>
      </div>

      {/* Search and Filter Toolbar */}
      <div className="mt-6 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1 flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2 bg-[#F5F7FA]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant name, cuisine, area..."
              className="w-full text-sm bg-transparent text-[#152238] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                vegOnly
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-[#152238] border-slate-200 hover:border-slate-300'
              }`}
            >
              Pure Veg Only
            </button>
            <button
              type="button"
              onClick={() => setOpenOnly((v) => !v)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                openOnly
                  ? 'bg-[#071B3A] text-white border-[#071B3A]'
                  : 'bg-white text-[#152238] border-slate-200 hover:border-slate-300'
              }`}
            >
              Open Now
            </button>
            <button
              type="button"
              onClick={() => setFastOnly((v) => !v)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                fastOnly
                  ? 'bg-[#12D9FF] text-[#071B3A] border-[#12D9FF]'
                  : 'bg-white text-[#152238] border-slate-200 hover:border-slate-300'
              }`}
            >
              Express ≤ 22m
            </button>
            <select
              aria-label="Minimum rating"
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-[#152238]"
            >
              <option value={0}>Any Rating</option>
              <option value={4.5}>Rating 4.5+</option>
              <option value={4.7}>Rating 4.7+</option>
            </select>
            <select
              aria-label="Maximum minimum order price"
              value={maxMinOrder}
              onChange={(e) => setMaxMinOrder(Number(e.target.value))}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-[#152238]"
            >
              <option value={500}>Any Price Tier</option>
              <option value={150}>Min Order ≤ ₹150</option>
              <option value={200}>Min Order ≤ ₹200</option>
            </select>
            <select
              aria-label="Maximum delivery fee"
              value={maxFee}
              onChange={(e) => setMaxFee(Number(e.target.value))}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-[#152238]"
            >
              <option value={100}>Any Delivery Fee</option>
              <option value={25}>Fee up to ₹25</option>
              <option value={20}>Fee up to ₹20</option>
            </select>
            <select
              aria-label="Sort restaurants"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-[#152238]"
            >
              <option value="rating">Top Rated</option>
              <option value="nearest">Nearest Distance</option>
              <option value="deliveryFee">Lowest Fee</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pt-1">
          <SlidersHorizontal className="w-4 h-4 text-slate-400 shrink-0 mr-1" />
          {['All', ...cuisines].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCuisine(c)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCuisine === c
                  ? 'bg-[#071B3A] text-white'
                  : 'bg-[#F5F7FA] text-[#152238] hover:bg-slate-200/70'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-10 bg-white rounded-xl border border-slate-200 p-10 text-center">
          <p className="text-base font-semibold text-[#071B3A]">No matching restaurants found</p>
          <p className="mt-1 text-sm text-slate-500">
            Clear your search or relax rating and delivery fee filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSelectedCuisine('All');
              setVegOnly(false);
              setOpenOnly(false);
              setMinRating(0);
              setMaxFee(100);
              setMaxMinOrder(500);
            }}
            className="mt-4 px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((rest) => {
            const isFav = favoriteRestaurantIds.includes(rest.id);
            return (
              <Link
                key={rest.id}
                to={`/restaurants/${rest.slug}`}
                className="group relative bg-white rounded-xl border border-slate-200 overflow-hidden hover:-translate-y-0.5 hover:shadow-md transition-all"
              >
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                  <SafeFoodImage
                    src={rest.coverImageUrl}
                    alt={rest.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
                    onClick={(e) => handleToggleFavorite(e, rest.id)}
                    className="absolute top-3 right-3 p-2 rounded-full bg-white/90 hover:bg-white shadow-sm cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 ${isFav ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}`}
                    />
                  </button>
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#071B3A] truncate">
                      {rest.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#071B3A] tabular-nums shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-1">
                    {rest.cuisine} · {rest.isVegOnly ? 'Pure Veg' : 'Veg & Non-Veg'} ·{' '}
                    {rest.isOpen ? 'Open' : 'Closed'} · {rest.distanceKm.toFixed(1)} km
                  </p>
                  <p className="mt-2 text-xs text-slate-600 line-clamp-2">{rest.description}</p>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span>{rest.avgPrepMinutes} mins · 0% Markup</span>
                    <span>
                      ₹{rest.deliveryFee} fee · ₹{rest.minOrderAmount} min order
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};
