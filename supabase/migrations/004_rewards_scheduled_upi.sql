-- Migration 004: TAQVION Coins Rewards, Scheduled Delivery Slots & Zero-Key UPI QR References

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS loyalty_coins INTEGER NOT NULL DEFAULT 100;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS coins_redeemed_inr INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coins_earned INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scheduled_for TEXT NOT NULL DEFAULT 'ASAP',
  ADD COLUMN IF NOT EXISTS upi_reference TEXT NOT NULL DEFAULT '';

INSERT INTO app_settings (key, value) VALUES
  ('merchant_upi_id', 'taqvionfood@upi'),
  ('cashback_percent', '5'),
  ('max_coin_redeem_percent', '20')
ON CONFLICT (key) DO NOTHING;
