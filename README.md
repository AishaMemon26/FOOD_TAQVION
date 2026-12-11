# TAQVION FOOD — Full-Stack Food Delivery & Restaurant Subscription Platform

TAQVION FOOD is a production-oriented, four-panel food ordering, kitchen management, subscription billing, and live delivery platform designed for Himatnagar, Sabarkantha (Gujarat), and pan-India expansion.

## Panels & Modules

1. **Customer Panel (`/`, `/restaurants`, `/restaurants/:slug`, `/cart`, `/checkout`, `/orders`, `/orders/:id`, `/account`)**
   - Location selector, search, Veg/Non-Veg & cuisine filters, item variants & add-ons, single-restaurant cart validation, coupons, GPS checkout, Razorpay & COD payment modes, live WebSocket order tracking map, 4-digit delivery OTP, invoice download, reviews, and support tickets.
2. **Restaurant Owner Panel (`/restaurant-panel`)**
   - Live order inbox with kitchen acceptance, preparation, and ready-for-pickup transitions, full menu CRUD (variants, add-ons, sold-out toggles), kitchen hours/fee settings, subscription status & receipts, and customer review replies.
3. **Delivery Partner Panel (`/delivery-panel`)**
   - Mobile-first online/offline toggle, atomic order claiming (prevents race-condition double claims), live GPS location updates, step-by-step pickup/on-the-way/OTP-verified delivery completion, COD cash tracking, and earnings ledger.
4. **Super Admin / Platform Owner Panel (`/admin`)**
   - Founder-gated governance console with KPIs, CSV export, restaurant & delivery partner onboarding approvals, manual dispatch, monthly/yearly/custom subscription plan management & expiry checks, refunds, COD reconciliation, coupons, zones, support replies, user roles, and immutable audit logs.
5. **Public Website & Onboarding (`/offers`, `/partner-with-us`, `/register/restaurant`, `/register/delivery`, `/support`, `/about`, `/contact`, `/legal/*`)**
   - Installable PWA with Web App Manifest, Workbox service worker (excluding private `/api/*` data), and offline indicator.
