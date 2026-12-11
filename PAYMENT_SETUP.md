# TAQVION FOOD — Payment Setup Guide (Razorpay & COD)

## Architecture
- **Server-Side Totals**: `POST /api/orders` recalculates item prices, variants, add-ons, coupon discounts, delivery fees, and 5% GST strictly on the server from `menu_items`.
- **Razorpay Order Creation & Verification**:
  - Live/Test Razorpay orders are created server-side via `https://api.razorpay.com/v1/orders` when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured.
  - Payment confirmation requires HMAC-SHA256 signature verification on `POST /api/payments/razorpay/verify`.
  - Webhooks at `POST /api/webhooks/razorpay` verify `x-razorpay-signature` against `RAZORPAY_WEBHOOK_SECRET` and deduplicate via `payment_webhook_events.event_id`.
- **Test Mode Behavior**: When `RAZORPAY_KEY_SECRET` is unset, checkout enters an explicit Test Mode authorization dialog and never marks an order paid without backend verification.
- **Cash on Delivery (COD)**: Orders start in `cod_due`, transition to `cod_collected` only after the delivery partner verifies the 4-digit customer OTP, and support Admin cash reconciliation.
