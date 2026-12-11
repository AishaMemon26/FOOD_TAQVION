# TAQVION FOOD — Security Checklist

- **Authentication**: Every private `/api/*` and `/ws` connection verifies Firebase ID tokens via `firebase-admin` (`verifyIdToken`).
- **Role-Based Access Control**: Roles (`customer`, `restaurant_owner`, `restaurant_staff`, `delivery_partner`, `admin`, `super_admin`) are resolved strictly from the server `users` table and `FOUNDER_ADMIN_EMAIL`. Client-supplied roles are never trusted.
- **Parameterized SQL**: All PostgreSQL queries use Drizzle ORM parameterized builders (`eq`, `and`, `inArray`).
- **Secret Isolation**: `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `FCM_SERVER_KEY`, and `WHATSAPP_API_TOKEN` remain server-side only.
- **Atomic Concurrency**: Delivery partner claiming uses `WHERE delivery_partner_id IS NULL` inside a PostgreSQL transaction; order creation enforces `idempotency_key` uniqueness.
- **PWA Cache Hygiene**: Workbox `navigateFallbackDenylist` excludes `/api/` and `/ws` so private customer or order data is never cached in the service worker.
