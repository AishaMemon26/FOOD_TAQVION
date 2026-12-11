# TAQVION FOOD — Database Guide

## Live PostgreSQL Schema (Drizzle ORM)
Defined in `src/db/schema.ts` and verified in Cloud SQL PostgreSQL (`public` schema, 28 tables):
- **Identity & Addresses**: `users`, `customer_addresses`
- **Catalog & Zones**: `cuisines`, `food_categories`, `delivery_zones`
- **Restaurants & Subscriptions**: `restaurants`, `restaurant_applications`, `subscription_plans`, `restaurant_subscriptions`, `subscription_payments`
- **Menus & Promotions**: `menu_items`, `coupons`, `banners`
- **Orders & Payments**: `orders`, `order_items`, `order_status_history`, `payments`, `payment_webhook_events`, `refunds`
- **Delivery & Tracking**: `delivery_partners`, `delivery_locations`, `delivery_earnings`
- **Engagement & Governance**: `favorites`, `reviews`, `support_tickets`, `notifications`, `app_settings`, `audit_logs`

## Supabase Reference Migrations
Mirror SQL DDL, indexes, strict Row Level Security policies, and atomic RPC helpers are provided in:
- `supabase/migrations/001_taqvion_complete_schema.sql`
- `supabase/migrations/002_rls_and_functions.sql`
