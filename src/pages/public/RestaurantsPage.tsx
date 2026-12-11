import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, Star } from 'lucide-react';
import { SafeFoodImage } from '../../components/SafeFoodImage.tsx';
import type { Restaurant } from '../../types/taqvion.ts';

export const RestaurantsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [minRating, setMinRating] = useState(0);
  const [maxFee, setMaxFee] = useState(100);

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

  const filtered = useMemo(() => {
    return restaurants.filter((r) => {
      if (vegOnly && !r.isVegOnly) return false;
      if (openOnly && !r.isOpen) return false;
      if (r.rating < minRating) return false;
      if (r.deliveryFee > maxFee) return false;
      if (selectedCuisine !== 'All' && r.cuisine.toLowerCase() !== selectedCuisine.toLowerCase()) {
        return false;
      }
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${r.name} ${r.cuisine} ${r.category} ${r.city} ${r.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [restaurants, vegOnly, openOnly, minRating, maxFee, selectedCuisine, query]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#071B3A]">
            Restaurants in Himatnagar &amp; Sabarkantha
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse verified kitchens, compare delivery times, and filter by diet or rating.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          Showing {filtered.length} of {restaurants.length} kitchens
        </span>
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
              aria-label="Maximum delivery fee"
              value={maxFee}
              onChange={(e) => setMaxFee(Number(e.target.value))}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-[#152238]"
            >
              <option value={100}>Any Delivery Fee</option>
              <option value={25}>Fee up to ₹25</option>
              <option value={20}>Fee up to ₹20</option>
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
            }}
            className="mt-4 px-4 py-2 rounded-lg bg-[#071B3A] text-white text-xs font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((rest) => (
            <Link
              key={rest.id}
              to={`/restaurants/${rest.slug}`}
              className="group bg-white rounded-xl border border-slate-200 overflow-hidden hover:-translate-y-0.5 hover:shadow-md transition-all"
            >
              <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                <SafeFoodImage
                  src={rest.coverImageUrl}
                  alt={rest.name}
                  className="w-full h-full object-cover"
                />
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
                  {rest.isOpen ? 'Open' : 'Closed'}
                </p>
                <p className="mt-2 text-xs text-slate-600 line-clamp-2">{rest.description}</p>
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>{rest.avgPrepMinutes} mins prep</span>
                  <span>
                    ₹{rest.deliveryFee} fee · ₹{rest.minOrderAmount} min order
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
