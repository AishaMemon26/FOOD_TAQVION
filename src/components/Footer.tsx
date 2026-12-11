import React from 'react';
import { Link } from 'react-router-dom';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { useAuth } from '../context/AuthContext.tsx';

export const Footer: React.FC = () => {
  const { dbUser } = useAuth();

  return (
    <footer className="bg-[#071B3A] text-white border-t border-white/10 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
        <div>
          <p className="font-display text-lg font-extrabold tracking-tight text-white">
            TAQVION FOOD
          </p>
          <p className="mt-3 text-sm text-white/75 leading-relaxed">
            Serving Himatnagar, Idar, Prantij, and Sabarkantha with zero-commission local restaurant
            partnerships and real-time order tracking across India.
          </p>
          <div className="mt-5">
            <PWAInstallButton variant="dark" />
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Explore</h3>
          <ul className="space-y-2 text-sm text-white/75">
            <li>
              <Link to="/restaurants" className="hover:text-[#12D9FF] transition-colors">
                All Restaurants
              </Link>
            </li>
            <li>
              <Link to="/offers" className="hover:text-[#12D9FF] transition-colors">
                Offers &amp; Coupons
              </Link>
            </li>
            <li>
              <Link to="/orders" className="hover:text-[#12D9FF] transition-colors">
                Track My Orders
              </Link>
            </li>
            <li>
              <Link to="/support" className="hover:text-[#12D9FF] transition-colors">
                Help &amp; Support
              </Link>
            </li>
            <li>
              <Link to="/about" className="hover:text-[#12D9FF] transition-colors">
                About Us
              </Link>
            </li>
            <li>
              <Link to="/contact" className="hover:text-[#12D9FF] transition-colors">
                Contact Us
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Partner &amp; Portals</h3>
          <ul className="space-y-2 text-sm text-white/75">
            <li>
              <Link to="/partner-with-us" className="hover:text-[#12D9FF] transition-colors">
                Partner With Us
              </Link>
            </li>
            <li>
              <Link to="/register/restaurant" className="hover:text-[#12D9FF] transition-colors">
                Restaurant Registration
              </Link>
            </li>
            <li>
              <Link to="/register/delivery" className="hover:text-[#12D9FF] transition-colors">
                Delivery Partner Registration
              </Link>
            </li>
            <li>
              <Link to="/restaurant-panel" className="hover:text-[#12D9FF] transition-colors">
                Restaurant Owner Panel
              </Link>
            </li>
            <li>
              <Link to="/delivery-panel" className="hover:text-[#12D9FF] transition-colors">
                Delivery Partner Panel
              </Link>
            </li>
            {(dbUser?.role === 'super_admin' || dbUser?.role === 'admin') && (
              <li>
                <Link to="/admin" className="text-[#12D9FF] hover:underline font-medium">
                  Super Admin Console
                </Link>
              </li>
            )}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Policies &amp; Operations</h3>
          <ul className="space-y-2 text-sm text-white/75">
            <li>
              <Link to="/legal/privacy" className="hover:text-[#12D9FF] transition-colors">
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link to="/legal/terms" className="hover:text-[#12D9FF] transition-colors">
                Terms &amp; Conditions
              </Link>
            </li>
            <li>
              <Link to="/legal/refund" className="hover:text-[#12D9FF] transition-colors">
                Cancellation &amp; Refund Policy
              </Link>
            </li>
          </ul>
          <p className="mt-5 text-xs text-white/60">
            Support Desk: Motipura Circle, Himatnagar, Sabarkantha, Gujarat 383001
          </p>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/60">
          <span>© 2026 TAQVION FOOD. Built for Himatnagar, Sabarkantha &amp; India.</span>
          <span>Zero-Commission Restaurant Ecosystem · Razorpay &amp; COD Ready</span>
        </div>
      </div>
    </footer>
  );
};
