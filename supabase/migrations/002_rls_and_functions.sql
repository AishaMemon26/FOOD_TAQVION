-- TAQVION FOOD Strict Row Level Security & Atomic Assignment Functions
-- Never uses USING(true) on private tables.

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT role FROM public.users WHERE uid = auth.uid()::text LIMIT 1;
$$;

-- Users: self read only, admins read all
CREATE POLICY "users_self_read" ON users
  FOR SELECT USING (uid = auth.uid()::text OR public.current_user_role() IN ('admin','super_admin'));

-- Customer addresses: owner only
CREATE POLICY "addresses_owner_all" ON customer_addresses
  FOR ALL USING (
    user_id IN (SELECT id FROM users WHERE uid = auth.uid()::text)
    OR public.current_user_role() IN ('admin','super_admin')
  );

-- Restaurants: approved public catalog, owners manage own, admins manage all
CREATE POLICY "restaurants_public_approved" ON restaurants
  FOR SELECT USING (
    is_approved = TRUE
    OR owner_user_id IN (SELECT id FROM users WHERE uid = auth.uid()::text)
    OR public.current_user_role() IN ('admin','super_admin')
  );

-- Orders: strictly visible to customer, restaurant owner, assigned delivery partner, or admin
CREATE POLICY "orders_participant_read" ON orders
  FOR SELECT USING (
    customer_user_id IN (SELECT id FROM users WHERE uid = auth.uid()::text)
    OR restaurant_id IN (SELECT id FROM restaurants WHERE owner_user_id IN (SELECT id FROM users WHERE uid = auth.uid()::text))
    OR delivery_partner_id IN (SELECT id FROM delivery_partners WHERE user_id IN (SELECT id FROM users WHERE uid = auth.uid()::text))
    OR public.current_user_role() IN ('admin','super_admin')
  );

-- Atomic delivery claim RPC preventing race conditions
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
    AND status IN ('restaurant_accepted', 'preparing', 'ready_for_pickup');

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;
