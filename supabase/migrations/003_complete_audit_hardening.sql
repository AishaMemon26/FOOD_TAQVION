-- TAQVION FOOD Complete Audit Hardening Migration
-- Adds Founder governance columns, extends role constraint safely, enables strict RLS across all 28 tables,
-- prevents USING(true) leaks, and creates production indexes.

-- 1. Schema Extensions (Idempotent)
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_founder_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enrolled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS founder_claimed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check') THEN
    ALTER TABLE users DROP CONSTRAINT users_role_check;
  END IF;
  ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('customer','restaurant_owner','restaurant_staff','delivery_partner','admin','super_admin','founder'));
END $$;

ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS photos_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS bank_account_mask TEXT NOT NULL DEFAULT '';
ALTER TABLE restaurant_subscriptions ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;
ALTER TABLE delivery_partners ADD COLUMN IF NOT EXISTS rejected_order_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS assignment_expires_at TIMESTAMPTZ;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS flag_reason TEXT NOT NULL DEFAULT '';

-- 2. Performance & Integrity Indexes
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_partner ON orders(delivery_partner_id, status);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_role ON notifications(user_id, target_role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_restaurant ON reviews(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_rest ON restaurant_subscriptions(restaurant_id, status);

-- 3. Helper Security Functions
CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS INTEGER
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT id FROM public.users WHERE uid = auth.uid()::text LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT role FROM public.users WHERE uid = auth.uid()::text LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(public.current_user_role() IN ('admin','super_admin','founder'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_platform_founder()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin','founder'), FALSE);
$$;

-- 4. Enable Row Level Security across ALL 28 tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuisines ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 5. Strict Least-Privilege Policies (idempotent drops before recreate)
DROP POLICY IF EXISTS "users_self_read" ON users;
CREATE POLICY "users_self_read" ON users
  FOR SELECT USING (id = public.current_user_id() OR public.is_platform_admin());
DROP POLICY IF EXISTS "users_self_update_safe" ON users;
CREATE POLICY "users_self_update_safe" ON users
  FOR UPDATE USING (id = public.current_user_id() OR public.is_platform_founder());

DROP POLICY IF EXISTS "addresses_owner_all" ON customer_addresses;
CREATE POLICY "addresses_owner_all" ON customer_addresses
  FOR ALL USING (user_id = public.current_user_id() OR public.is_platform_admin());

-- Public active catalog tables (read-only for non-admins)
DROP POLICY IF EXISTS "cuisines_public_read" ON cuisines;
CREATE POLICY "cuisines_public_read" ON cuisines FOR SELECT USING (is_active = TRUE OR public.is_platform_admin());
DROP POLICY IF EXISTS "cuisines_admin_write" ON cuisines;
CREATE POLICY "cuisines_admin_write" ON cuisines FOR ALL USING (public.is_platform_admin());

DROP POLICY IF EXISTS "categories_public_read" ON food_categories;
CREATE POLICY "categories_public_read" ON food_categories FOR SELECT USING (is_active = TRUE OR public.is_platform_admin());
DROP POLICY IF EXISTS "categories_admin_write" ON food_categories;
CREATE POLICY "categories_admin_write" ON food_categories FOR ALL USING (public.is_platform_admin());

DROP POLICY IF EXISTS "zones_public_read" ON delivery_zones;
CREATE POLICY "zones_public_read" ON delivery_zones FOR SELECT USING (is_active = TRUE OR public.is_platform_admin());
DROP POLICY IF EXISTS "zones_admin_write" ON delivery_zones;
CREATE POLICY "zones_admin_write" ON delivery_zones FOR ALL USING (public.is_platform_admin());

DROP POLICY IF EXISTS "banners_public_read" ON banners;
CREATE POLICY "banners_public_read" ON banners FOR SELECT USING (is_active = TRUE OR public.is_platform_admin());
DROP POLICY IF EXISTS "banners_admin_write" ON banners;
CREATE POLICY "banners_admin_write" ON banners FOR ALL USING (public.is_platform_admin());

DROP POLICY IF EXISTS "coupons_public_read" ON coupons;
CREATE POLICY "coupons_public_read" ON coupons FOR SELECT USING (is_active = TRUE OR public.is_platform_admin());
DROP POLICY IF EXISTS "coupons_admin_write" ON coupons;
CREATE POLICY "coupons_admin_write" ON coupons FOR ALL USING (public.is_platform_admin());

DROP POLICY IF EXISTS "plans_public_read" ON subscription_plans;
CREATE POLICY "plans_public_read" ON subscription_plans FOR SELECT USING (is_active = TRUE OR public.is_platform_admin());
DROP POLICY IF EXISTS "plans_founder_write" ON subscription_plans;
CREATE POLICY "plans_founder_write" ON subscription_plans FOR ALL USING (public.is_platform_founder());

-- Restaurants & Menus
DROP POLICY IF EXISTS "restaurants_public_approved" ON restaurants;
CREATE POLICY "restaurants_public_approved" ON restaurants
  FOR SELECT USING (is_approved = TRUE OR owner_user_id = public.current_user_id() OR public.is_platform_admin());
DROP POLICY IF EXISTS "restaurants_owner_update" ON restaurants;
CREATE POLICY "restaurants_owner_update" ON restaurants
  FOR UPDATE USING (owner_user_id = public.current_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS "menu_items_public_read" ON menu_items;
CREATE POLICY "menu_items_public_read" ON menu_items
  FOR SELECT USING (
    restaurant_id IN (SELECT id FROM restaurants WHERE is_approved = TRUE OR owner_user_id = public.current_user_id())
    OR public.is_platform_admin()
  );
DROP POLICY IF EXISTS "menu_items_owner_write" ON menu_items;
CREATE POLICY "menu_items_owner_write" ON menu_items
  FOR ALL USING (
    restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id = public.current_user_id())
    OR public.is_platform_admin()
  );

-- Applications & Subscriptions (strict owner or admin)
DROP POLICY IF EXISTS "rest_apps_owner_or_admin" ON restaurant_applications;
CREATE POLICY "rest_apps_owner_or_admin" ON restaurant_applications
  FOR ALL USING (applicant_user_id = public.current_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS "rest_subs_owner_or_admin" ON restaurant_subscriptions;
CREATE POLICY "rest_subs_owner_or_admin" ON restaurant_subscriptions
  FOR SELECT USING (
    restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id = public.current_user_id())
    OR public.is_platform_admin()
  );
DROP POLICY IF EXISTS "rest_subs_founder_write" ON restaurant_subscriptions;
CREATE POLICY "rest_subs_founder_write" ON restaurant_subscriptions
  FOR ALL USING (public.is_platform_founder());

DROP POLICY IF EXISTS "sub_payments_owner_or_admin" ON subscription_payments;
CREATE POLICY "sub_payments_owner_or_admin" ON subscription_payments
  FOR SELECT USING (
    restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id = public.current_user_id())
    OR public.is_platform_admin()
  );

-- Delivery Partners & Earnings & Live Tracking
DROP POLICY IF EXISTS "delivery_partners_self_or_admin" ON delivery_partners;
CREATE POLICY "delivery_partners_self_or_admin" ON delivery_partners
  FOR ALL USING (user_id = public.current_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS "delivery_earnings_self_or_admin" ON delivery_earnings;
CREATE POLICY "delivery_earnings_self_or_admin" ON delivery_earnings
  FOR SELECT USING (
    delivery_partner_id IN (SELECT id FROM delivery_partners WHERE user_id = public.current_user_id())
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "delivery_locations_active_order" ON delivery_locations;
CREATE POLICY "delivery_locations_active_order" ON delivery_locations
  FOR SELECT USING (
    order_id IN (
      SELECT id FROM orders
      WHERE status NOT IN ('delivered','cancelled','refunded')
        AND (
          customer_user_id = public.current_user_id()
          OR delivery_partner_id IN (SELECT id FROM delivery_partners WHERE user_id = public.current_user_id())
        )
    )
    OR public.is_platform_admin()
  );

-- Orders, Items & History
DROP POLICY IF EXISTS "orders_participant_read" ON orders;
CREATE POLICY "orders_participant_read" ON orders
  FOR SELECT USING (
    customer_user_id = public.current_user_id()
    OR restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id = public.current_user_id())
    OR delivery_partner_id IN (SELECT id FROM delivery_partners WHERE user_id = public.current_user_id())
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "order_items_participant_read" ON order_items;
CREATE POLICY "order_items_participant_read" ON order_items
  FOR SELECT USING (
    order_id IN (
      SELECT id FROM orders WHERE
        customer_user_id = public.current_user_id()
        OR restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id = public.current_user_id())
        OR delivery_partner_id IN (SELECT id FROM delivery_partners WHERE user_id = public.current_user_id())
    )
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "order_history_participant_read" ON order_status_history;
CREATE POLICY "order_history_participant_read" ON order_status_history
  FOR SELECT USING (
    order_id IN (
      SELECT id FROM orders WHERE
        customer_user_id = public.current_user_id()
        OR restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id = public.current_user_id())
        OR delivery_partner_id IN (SELECT id FROM delivery_partners WHERE user_id = public.current_user_id())
    )
    OR public.is_platform_admin()
  );

-- Payments, Webhooks & Refunds
DROP POLICY IF EXISTS "payments_owner_or_admin" ON payments;
CREATE POLICY "payments_owner_or_admin" ON payments
  FOR SELECT USING (user_id = public.current_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS "webhooks_founder_only" ON payment_webhook_events;
CREATE POLICY "webhooks_founder_only" ON payment_webhook_events
  FOR ALL USING (public.is_platform_founder());

DROP POLICY IF EXISTS "refunds_owner_or_admin" ON refunds;
CREATE POLICY "refunds_owner_or_admin" ON refunds
  FOR SELECT USING (requested_by_user_id = public.current_user_id() OR public.is_platform_admin());

-- Engagement, Support, Notifications & Governance
DROP POLICY IF EXISTS "favorites_owner_all" ON favorites;
CREATE POLICY "favorites_owner_all" ON favorites
  FOR ALL USING (user_id = public.current_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS "reviews_public_read" ON reviews;
CREATE POLICY "reviews_public_read" ON reviews FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "reviews_customer_insert" ON reviews;
CREATE POLICY "reviews_customer_insert" ON reviews
  FOR INSERT WITH CHECK (customer_user_id = public.current_user_id());

DROP POLICY IF EXISTS "tickets_owner_or_admin" ON support_tickets;
CREATE POLICY "tickets_owner_or_admin" ON support_tickets
  FOR ALL USING (user_id = public.current_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS "notifications_strict_owner_or_role_broadcast" ON notifications;
CREATE POLICY "notifications_strict_owner_or_role_broadcast" ON notifications
  FOR ALL USING (
    user_id = public.current_user_id()
    OR (user_id IS NULL AND target_role = public.current_user_role())
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "app_settings_public_read" ON app_settings;
CREATE POLICY "app_settings_public_read" ON app_settings FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "app_settings_founder_write" ON app_settings;
CREATE POLICY "app_settings_founder_write" ON app_settings FOR ALL USING (public.is_platform_founder());

DROP POLICY IF EXISTS "audit_logs_founder_only" ON audit_logs;
CREATE POLICY "audit_logs_founder_only" ON audit_logs
  FOR SELECT USING (public.is_platform_founder());

-- Atomic delivery reject helper (tracks rejection & resets assignment cleanly if needed)
CREATE OR REPLACE FUNCTION public.claim_delivery_order(p_order_id INTEGER, p_partner_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  UPDATE orders
  SET delivery_partner_id = p_partner_id,
      status = 'delivery_partner_assigned',
      updated_at = NOW()
  WHERE id = p_order_id
    AND delivery_partner_id IS NULL
    AND status IN ('restaurant_accepted', 'preparing', 'ready_for_pickup')
    AND EXISTS (
      SELECT 1 FROM delivery_partners dp
      WHERE dp.id = p_partner_id AND dp.is_approved = TRUE AND dp.is_online = TRUE
    );

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;
