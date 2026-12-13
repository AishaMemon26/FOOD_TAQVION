# TAQVION FOOD — Automated Test & Live Verification Report

## Executed Automated Test Suite
Command executed: `npx tsx --test tests/*.test.ts`

### Results
- **Suites Executed**: 3
  1. `Order State Machine` (`tests/orderStateMachine.test.ts`)
  2. `RBAC, Founder Governance & Isolation` (`tests/rbacAndIsolation.test.ts`)
  3. `Payment Signature, Webhook Deduplication & Pricing Integrity` (`tests/securityAndPricing.test.ts`)
- **Total Tests**: 14
- **Passed**: 14
- **Failed**: 0

### Verified Behaviors
1. All 11 order lifecycle statuses (`order_placed` through `delivered`, `cancelled`, `refund_processing`, `refunded`) and transition guards reject backward or unauthorized jumps.
2. Unauthenticated requests return `401`; `requireFounder` blocks `customer`, `restaurant_owner`, `restaurant_staff`, `delivery_partner`, and regular `admin` with `403`.
3. Cross-portal isolation prevents customers from accessing restaurant endpoints and prevents restaurant accounts from accessing delivery partner endpoints.
4. Razorpay HMAC-SHA256 signatures validate using constant-time comparison and reject tampering/length mismatches; deterministic SHA-256 webhook event IDs prevent duplicate replay.
5. Server-side subtotal, coupon cap, GST math, subscription grace-period/expiry evaluation, Himatnagar Haversine distances, cancellation window rules, and active-delivery-only GPS rules evaluate accurately.

## Build, Typecheck & Live Server Checks
- **Typecheck (`npm run lint` / `tsc --noEmit`)**: Passed (0 errors)
- **Production Bundle (`npm run build` / `vite build`)**: Passed cleanly
- **Live HTTP Endpoint Smoke Checks (`http://localhost:3000`)**:
  - `GET /api/health` -> `200`
  - `GET /api/catalog` -> `200`
  - `POST /api/coupons/validate` -> `200`
  - `GET /api/auth/me`, `/api/admin/overview`, `/api/restaurant-portal/overview`, `/api/delivery-portal/overview`, `POST /api/orders` (unauthenticated) -> `401`
  - `POST /api/webhooks/razorpay` (without `RAZORPAY_WEBHOOK_SECRET` configured) -> fails closed (`503`)
