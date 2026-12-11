import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { CartItem } from '../types/taqvion.ts';

interface CartContextValue {
  items: CartItem[];
  restaurantId: number | null;
  restaurantName: string;
  selectedCity: string;
  setSelectedCity: (city: string) => void;
  addItem: (item: CartItem, replaceIfDifferentRestaurant?: boolean) => { conflict: boolean };
  updateQuantity: (cartLineId: string, delta: number) => void;
  removeItem: (cartLineId: string) => void;
  clearCart: () => void;
  subtotalInr: number;
  totalCount: number;
}

const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = 'taqvion_cart_items_v1';
const CITY_STORAGE_KEY = 'taqvion_selected_city_v1';

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [selectedCity, setSelectedCity] = useState<string>(() => {
    return localStorage.getItem(CITY_STORAGE_KEY) || 'Himatnagar, Sabarkantha';
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(CITY_STORAGE_KEY, selectedCity);
    } catch {
      // ignore
    }
  }, [selectedCity]);

  const restaurantId = items.length > 0 ? items[0].restaurantId : null;
  const restaurantName = items.length > 0 ? items[0].restaurantName : '';

  const addItem = useCallback(
    (newItem: CartItem, replaceIfDifferentRestaurant = false): { conflict: boolean } => {
      if (items.length > 0 && items[0].restaurantId !== newItem.restaurantId) {
        if (!replaceIfDifferentRestaurant) {
          return { conflict: true };
        }
        setItems([newItem]);
        return { conflict: false };
      }

      setItems((prev) => {
        const idx = prev.findIndex((i) => i.cartLineId === newItem.cartLineId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], quantity: next[idx].quantity + newItem.quantity };
          return next;
        }
        return [...prev, newItem];
      });
      return { conflict: false };
    },
    [items],
  );

  const updateQuantity = useCallback((cartLineId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((item) =>
          item.cartLineId === cartLineId ? { ...item, quantity: item.quantity + delta } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }, []);

  const removeItem = useCallback((cartLineId: string) => {
    setItems((prev) => prev.filter((i) => i.cartLineId !== cartLineId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const subtotalInr = useMemo(
    () =>
      items.reduce((sum, item) => {
        const addonSum = item.addons.reduce((s, a) => s + a.priceInr, 0);
        const unit = item.basePriceInr + item.variantDeltaInr + addonSum;
        return sum + unit * item.quantity;
      }, 0),
    [items],
  );

  const totalCount = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        restaurantId,
        restaurantName,
        selectedCity,
        setSelectedCity,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        subtotalInr,
        totalCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
