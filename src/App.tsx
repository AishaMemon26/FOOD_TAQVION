import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { CartProvider } from './context/CartContext.tsx';
import { TopBar } from './components/TopBar.tsx';
import { Footer } from './components/Footer.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { HomePage } from './pages/public/HomePage.tsx';
import { RestaurantsPage } from './pages/public/RestaurantsPage.tsx';
import { RestaurantDetailPage } from './pages/public/RestaurantDetailPage.tsx';
import { CartCheckoutPage } from './pages/customer/CartCheckoutPage.tsx';
import { OrdersAndTrackingPage } from './pages/customer/OrdersAndTrackingPage.tsx';
import { AccountPage } from './pages/customer/AccountPage.tsx';
import {
  DeliveryRegistrationPage,
  OffersPage,
  PartnerWithUsPage,
  RestaurantRegistrationPage,
  StaticInfoPage,
  SupportPage,
} from './pages/public/InfoAndOnboardingPages.tsx';
import { RestaurantPanelPage } from './pages/restaurant/RestaurantPanelPage.tsx';
import { DeliveryPanelPage } from './pages/delivery/DeliveryPanelPage.tsx';
import { AdminPanelPage } from './pages/admin/AdminPanelPage.tsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#152238]">
            <TopBar />
            <main className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/restaurants" element={<RestaurantsPage />} />
                <Route path="/restaurants/:slug" element={<RestaurantDetailPage />} />
                <Route path="/cart" element={<CartCheckoutPage />} />
                <Route path="/checkout" element={<CartCheckoutPage />} />
                <Route path="/orders" element={<OrdersAndTrackingPage />} />
                <Route path="/orders/:id" element={<OrdersAndTrackingPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/offers" element={<OffersPage />} />
                <Route path="/support" element={<SupportPage />} />
                <Route path="/partner-with-us" element={<PartnerWithUsPage />} />
                <Route path="/register/restaurant" element={<RestaurantRegistrationPage />} />
                <Route path="/register/delivery" element={<DeliveryRegistrationPage />} />
                <Route path="/restaurant-panel" element={<RestaurantPanelPage />} />
                <Route path="/delivery-panel" element={<DeliveryPanelPage />} />
                <Route path="/admin" element={<AdminPanelPage />} />
                <Route path="/about" element={<StaticInfoPage page="about" />} />
                <Route path="/contact" element={<StaticInfoPage page="contact" />} />
                <Route path="/legal/privacy" element={<StaticInfoPage page="privacy" />} />
                <Route path="/legal/terms" element={<StaticInfoPage page="terms" />} />
                <Route path="/legal/refund" element={<StaticInfoPage page="refund" />} />
              </Routes>
            </main>
            <Footer />
            <OfflineIndicator />
            <AuthModal />
          </div>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
