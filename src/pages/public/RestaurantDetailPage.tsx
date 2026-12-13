import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Heart, Minus, Plus, Share2, ShoppingBag, Star, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { SafeFoodImage } from '../../components/SafeFoodImage.tsx';
import type { MenuAddon, MenuItem, MenuVariant, Restaurant } from '../../types/taqvion.ts';

interface ReviewItem {
  id: number;
  rating: number;
  comment: string;
  restaurantReply: string;
  createdAt: string;
  customerName: string;
}

export const RestaurantDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { dbUser, favoriteRestaurantIds, refreshUser, loginWithGoogle } = useAuth();
  const { items: cartItems, restaurantId: cartRestId, restaurantName: cartRestName, addItem, clearCart, subtotalInr, totalCount } = useCart();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [cashbackPercent, setCashbackPercent] = useState(5);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Customization modal state
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<MenuVariant | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<MenuAddon[]>([]);
  const [specialNotes, setSpecialNotes] = useState('');
  const [qty, setQty] = useState(1);
  const [conflictPendingItem, setConflictPendingItem] = useState<Parameters<typeof addItem>[0] | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    fetch(`/api/restaurants/${slug}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Not found'))))
      .then((data: {
        restaurant: Restaurant;
        menuItems: MenuItem[];
        reviews: ReviewItem[];
        rewardsConfig?: { cashbackPercent: number };
      }) => {
        setRestaurant(data.restaurant);
        setMenu(data.menuItems ?? []);
        setReviews(data.reviews ?? []);
        if (data.rewardsConfig?.cashbackPercent) {
          setCashbackPercent(data.rewardsConfig.cashbackPercent);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [slug]);

  // Support Group / Shared Cart URL (?shareCart=base64Json)
  useEffect(() => {
    const encoded = searchParams.get('shareCart');
    if (!encoded || !restaurant || menu.length === 0) return;
    try {
      const parsed = JSON.parse(atob(encoded)) as Array<{ id: number; qty: number; variant?: string }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        clearCart();
        const menuMap = new Map(menu.map((m) => [m.id, m]));
        for (const entry of parsed) {
          const item = menuMap.get(Number(entry.id));
          if (!item || !item.isAvailable || item.isSoldOut) continue;
          const variants = parseVariants(item.variantsJson);
          const matchedVariant = variants.find((v) => v.name === entry.variant);
          addItem(
            {
              cartLineId: `${item.id}:${matchedVariant?.name ?? ''}:`,
              menuItemId: item.id,
              restaurantId: restaurant.id,
              restaurantName: restaurant.name,
              name: item.name,
              basePriceInr: item.discountPriceInr ?? item.priceInr,
              variantName: matchedVariant?.name ?? '',
              variantDeltaInr: matchedVariant?.deltaInr ?? 0,
              addons: [],
              quantity: Math.max(1, Math.min(20, Number(entry.qty || 1))),
              specialNotes: '',
              isVeg: item.isVeg,
              imageUrl: item.imageUrl,
            },
            true,
          );
        }
      }
    } catch {
      // ignore malformed shared cart link
    } finally {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('shareCart');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, restaurant, menu, clearCart, addItem]);

  const categories = useMemo(() => {
    return ['All', ...Array.from(new Set(menu.map((m) => m.categoryName)))];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    return menu.filter((m) => {
      if (vegOnly && !m.isVeg) return false;
      if (selectedCategory !== 'All' && m.categoryName !== selectedCategory) return false;
      return true;
    });
  }, [menu, vegOnly, selectedCategory]);

  const parseVariants = (json: string): MenuVariant[] => {
    try {
      return JSON.parse(json || '[]') as MenuVariant[];
    } catch {
      return [];
    }
  };

  const parseAddons = (json: string): MenuAddon[] => {
    try {
      return JSON.parse(json || '[]') as MenuAddon[];
    } catch {
      return [];
    }
  };

  const openCustomize = (item: MenuItem) => {
    const variants = parseVariants(item.variantsJson);
    setCustomizingItem(item);
    setSelectedVariant(variants[0] ?? null);
    setSelectedAddons([]);
    setSpecialNotes('');
    setQty(1);
  };

  const confirmAddToCart = () => {
    if (!customizingItem || !restaurant) return;
    const basePriceInr = customizingItem.discountPriceInr ?? customizingItem.priceInr;
    const variantName = selectedVariant?.name ?? '';
    const variantDeltaInr = selectedVariant?.deltaInr ?? 0;
    const addonKey = selectedAddons.map((a) => a.name).sort().join('|');
    const cartLineId = `${customizingItem.id}:${variantName}:${addonKey}`;

    const cartEntry = {
      cartLineId,
      menuItemId: customizingItem.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      name: customizingItem.name,
      basePriceInr,
      variantName,
      variantDeltaInr,
      addons: selectedAddons,
      quantity: qty,
      specialNotes: specialNotes.trim(),
      isVeg: customizingItem.isVeg,
      imageUrl: customizingItem.imageUrl,
    };

    const res = addItem(cartEntry, false);
    if (res.conflict) {
      setConflictPendingItem(cartEntry);
      return;
    }
    setCustomizingItem(null);
  };

  const handleShareCart = async () => {
    if (!restaurant || cartItems.length === 0) return;
    const compact = cartItems.map((ci) => ({
      id: ci.menuItemId,
      qty: ci.quantity,
      variant: ci.variantName,
    }));
    const token = btoa(JSON.stringify(compact));
    const url = `${window.location.origin}/restaurants/${restaurant.slug}?shareCart=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch {
      // ignore if clipboard restricted
    }
  };

  const handleToggleFavorite = async () => {
    if (!restaurant) return;
    if (!dbUser) {
      await loginWithGoogle();
      return;
    }
    await authFetch('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ restaurantId: restaurant.id }),
    });
    await refreshUser();
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#071B3A]">Restaurant not found</h1>
        <Link to="/restaurants" className="mt-4 inline-block text-sm font-semibold text-[#071B3A] underline">
          Back to all restaurants
        </Link>
      </div>
    );
  }

  const isFav = favoriteRestaurantIds.includes(restaurant.id);
  const galleryPhotos = (() => {
    try {
      const arr = JSON.parse(restaurant.photosJson || '[]') as string[];
      return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch {
      return [];
    }
  })();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <Link
        to="/restaurants"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#071B3A]"
      >
        <ArrowLeft className="w-4 h-4" />
        All Restaurants
      </Link>

      {/* Restaurant Header Card */}
      <div className="mt-4 bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 h-56 lg:h-auto">
          <SafeFoodImage src={restaurant.coverImageUrl} alt={restaurant.name} />
        </div>
        <div className="lg:col-span-7 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {restaurant.logoUrl && (
                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
                    <SafeFoodImage
                      src={restaurant.logoUrl}
                      alt={`${restaurant.name} logo`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {restaurant.cuisine} · {restaurant.category} · {restaurant.city}, {restaurant.district}
                  </p>
                  <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#071B3A]">
                    {restaurant.name}
                  </h1>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleFavorite}
                aria-label={isFav ? 'Remove from favorites' : 'Save restaurant to favorites'}
                className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 inline-flex items-center justify-center hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <Heart
                  className={`w-5 h-5 ${isFav ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`}
                />
              </button>
            </div>

            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{restaurant.description}</p>
            <p className="mt-2 text-xs text-slate-500">
              {restaurant.address} · Hours: {restaurant.openingHours} · FSSAI: {restaurant.fssaiNumber}
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs tabular-nums">
            <div>
              <span className="text-slate-500 block">Rating</span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-bold text-[#071B3A] text-sm">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                {restaurant.rating.toFixed(1)} ({restaurant.reviewCount})
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Prep &amp; Delivery</span>
              <span className="mt-0.5 font-bold text-[#071B3A] text-sm block">
                {restaurant.avgPrepMinutes}–{restaurant.avgPrepMinutes + 10} mins
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Minimum Order</span>
              <span className="mt-0.5 font-bold text-[#071B3A] text-sm block">
                ₹{restaurant.minOrderAmount}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Delivery Fee</span>
              <span className="mt-0.5 font-bold text-[#071B3A] text-sm block">
                ₹{restaurant.deliveryFee}
              </span>
            </div>
          </div>
        </div>
      </div>

      {galleryPhotos.length > 0 && (
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {galleryPhotos.slice(0, 6).map((photo, idx) => (
            <div
              key={`${idx}-${photo.slice(0, 20)}`}
              className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-white"
            >
              <SafeFoodImage
                src={photo}
                alt={`${restaurant.name} gallery ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            </div>
          ))}
        </div>
      )}

      {/* Menu Filter & List */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#071B3A] text-white'
                      : 'bg-white text-[#152238] border border-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                vegOnly
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-[#152238] border-slate-200'
              }`}
            >
              Veg Only
            </button>
          </div>

          <div className="space-y-4">
            {filteredMenu.map((item) => {
              const effectivePrice = item.discountPriceInr ?? item.priceInr;
              const disabled = !item.isAvailable || item.isSoldOut || !restaurant.isOpen;
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-4 justify-between"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      {item.isVeg ? 'Pure Veg' : 'Non-Veg'} · {item.categoryName} · {item.prepMinutes} mins
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-[#071B3A]">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-sm font-bold text-[#071B3A] tabular-nums">
                      ₹{effectivePrice}
                      {item.discountPriceInr && (
                        <span className="ml-2 text-xs font-normal text-slate-400 line-through">
                          ₹{item.priceInr}
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="sm:w-36 shrink-0 flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-3">
                    <div className="w-24 h-20 sm:w-32 sm:h-24 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                      <SafeFoodImage src={item.imageUrl} alt={item.name} />
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => openCustomize(item)}
                      className="w-full sm:w-32 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-[#071B3A] text-white hover:bg-[#071B3A]/90"
                    >
                      {disabled ? 'Unavailable' : 'Add & Customize'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Customer Reviews */}
          <div className="mt-10 bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-bold text-[#071B3A]">
              Customer Reviews ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No verified reviews yet. Place an order to share your feedback.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {reviews.map((rev) => (
                  <div key={rev.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#071B3A]">{rev.customerName}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#071B3A] tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        {rev.rating}/5
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-700">{rev.comment}</p>
                    {rev.restaurantReply && (
                      <p className="mt-2 text-xs text-slate-600 bg-[#F5F7FA] p-2.5 rounded-lg">
                        <strong className="text-[#071B3A]">Kitchen Reply:</strong> {rev.restaurantReply}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Cart Summary Sidebar */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#071B3A]">Your Order Cart</h2>
            <ShoppingBag className="w-4 h-4 text-[#071B3A]" />
          </div>

          {cartItems.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              Your cart is empty. Select any dish to customize portions and add-ons.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-xs font-medium text-slate-500">
                From <strong className="text-[#071B3A]">{cartRestName}</strong>
              </p>
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {cartItems.map((ci) => {
                  const unit =
                    ci.basePriceInr +
                    ci.variantDeltaInr +
                    ci.addons.reduce((s, a) => s + a.priceInr, 0);
                  return (
                    <div key={ci.cartLineId} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-[#071B3A]">
                          {ci.quantity} × {ci.name}
                        </p>
                        {ci.variantName && <p className="text-slate-500">{ci.variantName}</p>}
                        {ci.addons.length > 0 && (
                          <p className="text-slate-500">
                            + {ci.addons.map((a) => a.name).join(', ')}
                          </p>
                        )}
                      </div>
                      <span className="font-bold text-[#071B3A] tabular-nums shrink-0">
                        ₹{unit * ci.quantity}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-[#071B3A] tabular-nums">
                <span>Subtotal ({totalCount} items)</span>
                <span>₹{subtotalInr}</span>
              </div>

              <div className="text-xs text-slate-600 space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span>0% Commission Fair-Price Savings</span>
                  <span className="font-semibold text-emerald-700">~₹{Math.round(subtotalInr * 0.28)}</span>
                </div>
                <div className="flex justify-between">
                  <span>TAQVION Coins Reward ({cashbackPercent}%)</span>
                  <span className="font-semibold text-[#071B3A]">
                    +{Math.max(1, Math.round((subtotalInr * cashbackPercent) / 100))} Coins
                  </span>
                </div>
              </div>

              {cartRestId === restaurant.id && subtotalInr < restaurant.minOrderAmount && (
                <p className="text-xs text-amber-700">
                  Add ₹{restaurant.minOrderAmount - subtotalInr} more to reach minimum order.
                </p>
              )}

              <button
                type="button"
                onClick={() => navigate('/checkout')}
                className="w-full py-3 rounded-lg bg-[#12D9FF] text-[#071B3A] text-sm font-bold hover:bg-[#12D9FF]/90 transition-colors cursor-pointer"
              >
                Proceed to Checkout
              </button>

              {cartRestId === restaurant.id && (
                <button
                  type="button"
                  onClick={handleShareCart}
                  className="w-full py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#071B3A] hover:bg-[#F5F7FA] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {shareCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      Group Cart Link Copied
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      Share Group Cart Link
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Item Customization Modal */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {customizingItem.isVeg ? 'Pure Veg' : 'Non-Veg'} · {customizingItem.categoryName}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#071B3A]">
                  {customizingItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                aria-label="Close customization modal"
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {parseVariants(customizingItem.variantsJson).length > 0 && (
              <div className="mt-5">
                <h4 className="text-xs font-bold text-[#071B3A] mb-2">Choose Portion / Variant</h4>
                <div className="space-y-2">
                  {parseVariants(customizingItem.variantsJson).map((v) => (
                    <label
                      key={v.name}
                      className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-[#F5F7FA]"
                    >
                      <span className="flex items-center gap-2 text-sm text-[#152238]">
                        <input
                          type="radio"
                          name="variant"
                          checked={selectedVariant?.name === v.name}
                          onChange={() => setSelectedVariant(v)}
                        />
                        {v.name}
                      </span>
                      <span className="text-xs font-semibold text-[#071B3A] tabular-nums">
                        {v.deltaInr > 0 ? `+ ₹${v.deltaInr}` : 'Included'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {parseAddons(customizingItem.addonsJson).length > 0 && (
              <div className="mt-5">
                <h4 className="text-xs font-bold text-[#071B3A] mb-2">Optional Add-ons</h4>
                <div className="space-y-2">
                  {parseAddons(customizingItem.addonsJson).map((a) => {
                    const checked = selectedAddons.some((sa) => sa.name === a.name);
                    return (
                      <label
                        key={a.name}
                        className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-[#F5F7FA]"
                      >
                        <span className="flex items-center gap-2 text-sm text-[#152238]">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedAddons((prev) =>
                                checked ? prev.filter((x) => x.name !== a.name) : [...prev, a],
                              );
                            }}
                          />
                          {a.name}
                        </span>
                        <span className="text-xs font-semibold text-[#071B3A] tabular-nums">
                          + ₹{a.priceInr}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-5">
              <label className="text-xs font-bold text-[#071B3A] block mb-1.5">
                Special Cooking Instructions
              </label>
              <input
                type="text"
                value={specialNotes}
                onChange={(e) => setSpecialNotes(e.target.value)}
                placeholder="e.g. Less spicy, Jain preparation, no onion"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#071B3A]"
              />
            </div>

            <div className="mt-6 flex items-center justify-between gap-4">
              <div className="flex items-center border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-2.5 text-[#071B3A] cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-3 text-sm font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => q + 1)}
                  className="p-2.5 text-[#071B3A] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={confirmAddToCart}
                className="flex-1 py-3 px-4 rounded-lg bg-[#071B3A] text-white text-sm font-bold hover:bg-[#071B3A]/90 cursor-pointer tabular-nums"
              >
                Add · ₹
                {((customizingItem.discountPriceInr ?? customizingItem.priceInr) +
                  (selectedVariant?.deltaInr ?? 0) +
                  selectedAddons.reduce((s, a) => s + a.priceInr, 0)) *
                  qty}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Different-Restaurant Cart Conflict Modal */}
      {conflictPendingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-[#071B3A]">Replace items in cart?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Your cart currently contains items from <strong>{cartRestName}</strong>. Orders cannot
              mix multiple restaurants. Start a fresh cart from <strong>{restaurant.name}</strong>?
            </p>
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConflictPendingItem(null)}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#152238] cursor-pointer"
              >
                Keep Current Cart
              </button>
              <button
                type="button"
                onClick={() => {
                  addItem(conflictPendingItem, true);
                  setConflictPendingItem(null);
                  setCustomizingItem(null);
                }}
                className="flex-1 py-2.5 rounded-lg bg-[#071B3A] text-white text-xs font-bold cursor-pointer"
              >
                Replace Cart
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
