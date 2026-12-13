# TAQVION FOOD — Full-Stack Food Delivery & Restaurant Subscription Platform

TAQVION FOOD is a production-oriented, four-panel food ordering, kitchen management, subscription billing, and live delivery platform built for Himatnagar, Sabarkantha (Gujarat), and pan-India expansion.

## Panels & Modules

1. **Customer Panel (`/`, `/restaurants`, `/restaurants/:slug`, `/cart`, `/checkout`, `/orders`, `/orders/:id`, `/account`)**
   - Google, Email/Password, Password Reset, and Mobile OTP authentication, GPS Near Me distance sorting, Veg/Non-Veg & cuisine/rating/price/open filters, dish variants & add-ons, single-restaurant cart protection, coupons, COD & Razorpay payment verification, live WebSocket order tracking map, 4-digit delivery OTP, formatted HTML tax invoice download, cancellation window rules, verified order reviews, favorites, notifications, and support tickets.
2. **Founder & Super Admin Panel (`/admin`)**
   - Protected by a verified `founder` identity lock (`FOUNDER_ADMIN_EMAIL`) with date-filtered analytics, security readiness indicators, restaurant & delivery partner onboarding approvals with rejection reasons, owner email linking, commission & GST governance, monthly/yearly/custom subscription plans, renewal reminders & expiry checks, refunds, COD reconciliation, live rider GPS monitor, banners, categories, cuisines, user role governance, and audit logs.
3. **Restaurant Owner Panel (`/restaurant-panel`)**
   - Kitchen open/closed status, live order inbox with custom prep time & rejection reasons, full menu add/edit/sold-out/delete CRUD (variants, add-ons, photos, offer prices), complete kitchen profile/logo/gallery/GPS/FSSAI/GST/bank settings, weekly/monthly/COD-vs-Online financials, downloadable CSV report, subscription receipts, and review replies & flagging.
4. **Delivery Partner Panel (`/delivery-panel`)**
   - Approved + online gating, atomic order claiming, reject/release request flow, dual Google Maps navigation (Kitchen Pickup + Customer Drop), automatic `watchPosition` GPS sharing strictly during active deliveries (auto-stops on OTP delivery or cancellation), 4-digit OTP delivery completion, COD tracking, and earnings ledger.
5. **Public Website & Onboarding (`/offers`, `/partner-with-us`, `/register/restaurant`, `/register/delivery`, `/support`, `/about`, `/contact`, `/legal/*`)**
   - Installable PWA with Web App Manifest, Workbox service worker (excluding `/api/*` and `/ws`), and offline support.
