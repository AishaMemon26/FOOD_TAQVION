import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';

export const TopBar: React.FC = () => {
  const { dbUser, loginWithGoogle } = useAuth();
  const { totalCount } = useCart();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { label: 'Restaurants', to: '/restaurants' },
    { label: 'Offers', to: '/offers' },
    { label: 'Orders', to: '/orders' },
    { label: 'Partner', to: '/partner-with-us' },
    { label: 'Account', to: '/account' },
  ];

  const handlePrimaryAction = async () => {
    if (totalCount > 0) {
      navigate('/cart');
      return;
    }
    if (!dbUser) {
      await loginWithGoogle();
      return;
    }
    navigate('/cart');
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <Link
          to="/"
          className="font-display text-lg font-extrabold tracking-tight text-[#071B3A] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#12D9FF] rounded"
        >
          TAQVION FOOD
        </Link>

        {/* Zone 2: 5 single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#152238]/75">
          {navItems.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.to !== '/' && location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
                  active
                    ? 'text-[#071B3A] border-[#12D9FF] font-semibold'
                    : 'border-transparent hover:text-[#071B3A] hover:border-slate-300'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action + mobile menu button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#071B3A] text-white hover:bg-[#071B3A]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            <ShoppingBag className="w-4 h-4 text-[#12D9FF]" />
            {totalCount > 0 ? `Cart (${totalCount})` : dbUser ? 'View Cart' : 'Sign In'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#071B3A] hover:bg-slate-100 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="block py-2.5 px-3 rounded-lg text-sm font-medium text-[#152238] hover:bg-[#F5F7FA]"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
};
