-- TAQVION FOOD Complete PostgreSQL / Supabase Migration
-- Covers Identity, Restaurants, Subscriptions, Menus, Orders, Payments, Delivery, Reviews, Support & Governance

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','restaurant_owner','restaurant_staff','delivery_partner','admin','super_admin')),
  avatar_url TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_addresses (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Home',
  address_line TEXT NOT NULL,
  landmark TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Himatnagar',
  district TEXT NOT NULL DEFAULT 'Sabarkantha',
  postal_code TEXT NOT NULL DEFAULT '383001',
  lat DOUBLE PRECISION NOT NULL DEFAULT 23.5969,
  lng DOUBLE PRECISION NOT NULL DEFAULT 72.9630,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_zones (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  district TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 12,
  base_delivery_fee_inr INTEGER NOT NULL DEFAULT 25,
  per_km_fee_inr INTEGER NOT NULL DEFAULT 6,
  min_order_inr INTEGER NOT NULL DEFAULT 99,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS restaurants (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  cuisine TEXT NOT NULL DEFAULT 'Gujarati',
  category TEXT NOT NULL DEFAULT 'Family Dining',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Himatnagar',
  district TEXT NOT NULL DEFAULT 'Sabarkantha',
  postal_code TEXT NOT NULL DEFAULT '383001',
  lat DOUBLE PRECISION NOT NULL DEFAULT 23.5969,
  lng DOUBLE PRECISION NOT NULL DEFAULT 72.9630,
  opening_hours TEXT NOT NULL DEFAULT '09:00 AM - 11:00 PM',
  logo_url TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT NOT NULL DEFAULT '',
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.5,
  review_count INTEGER NOT NULL DEFAULT 0,
  min_order_amount INTEGER NOT NULL DEFAULT 120,
  delivery_fee INTEGER NOT NULL DEFAULT 25,
  avg_prep_minutes INTEGER NOT NULL DEFAULT 25,
  is_veg_only BOOLEAN NOT NULL DEFAULT FALSE,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  delivery_mode TEXT NOT NULL DEFAULT 'platform' CHECK (delivery_mode IN ('platform','restaurant','both')),
  fssai_number TEXT NOT NULL DEFAULT '',
  gst_number TEXT NOT NULL DEFAULT '',
  commission_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','yearly','custom')),
  price_inr INTEGER NOT NULL CHECK (price_inr > 0),
  duration_days INTEGER NOT NULL DEFAULT 30,
  grace_period_days INTEGER NOT NULL DEFAULT 5,
  features_json TEXT NOT NULL DEFAULT '[]',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_subscriptions (
  id SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','grace_period','expired','cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid','pending','unpaid','overdue','failed','refunded')),
  start_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expiry_date TIMESTAMPTZ NOT NULL,
  grace_end_date TIMESTAMPTZ NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  amount_inr INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_partners (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  vehicle_type TEXT NOT NULL DEFAULT 'Two-Wheeler',
  vehicle_number TEXT NOT NULL,
  license_number TEXT NOT NULL,
  emergency_contact TEXT NOT NULL DEFAULT '',
  bank_account_mask TEXT NOT NULL DEFAULT '',
  zone_name TEXT NOT NULL DEFAULT 'Himatnagar Central',
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','suspended')),
  current_lat DOUBLE PRECISION NOT NULL DEFAULT 23.5969,
  current_lng DOUBLE PRECISION NOT NULL DEFAULT 72.9630,
  last_location_at TIMESTAMPTZ,
  total_deliveries INTEGER NOT NULL DEFAULT 0,
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.8,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  delivery_partner_id INTEGER REFERENCES delivery_partners(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'order_placed',
  payment_method TEXT NOT NULL DEFAULT 'cod',
  payment_status TEXT NOT NULL DEFAULT 'pending',
  subtotal_inr INTEGER NOT NULL,
  delivery_fee_inr INTEGER NOT NULL DEFAULT 25,
  tax_inr INTEGER NOT NULL DEFAULT 0,
  discount_inr INTEGER NOT NULL DEFAULT 0,
  grand_total_inr INTEGER NOT NULL,
  coupon_code TEXT NOT NULL DEFAULT '',
  delivery_address_text TEXT NOT NULL,
  delivery_lat DOUBLE PRECISION NOT NULL DEFAULT 23.5969,
  delivery_lng DOUBLE PRECISION NOT NULL DEFAULT 72.9630,
  contact_phone TEXT NOT NULL,
  special_instructions TEXT NOT NULL DEFAULT '',
  delivery_otp TEXT NOT NULL,
  estimated_minutes INTEGER NOT NULL DEFAULT 35,
  prep_minutes INTEGER NOT NULL DEFAULT 20,
  cancellation_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_user_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_partner ON orders(delivery_partner_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
