# TAQVION FOOD — Setup Guide

## Prerequisites
- Node.js 20+
- Cloud SQL PostgreSQL instance (or PostgreSQL 15+ / Supabase PostgreSQL)
- Firebase Authentication project (`firebase-applet-config.json`) with Google, Email/Password, and Phone providers enabled as needed
- Razorpay API keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `VITE_RAZORPAY_KEY_ID`)

## Environment Configuration
Copy `.env.example` to `.env` and populate:
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
- `FOUNDER_ADMIN_EMAIL` (set to the authorized TAQVION Founder email, default `faridamemon231@gmail.com`)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (server-side only; mandatory in `NODE_ENV=production`)
- `VITE_RAZORPAY_KEY_ID` (public Razorpay key for frontend checkout)
- Optional integrations: `VITE_GOOGLE_MAPS_API_KEY`, `FCM_SERVER_KEY`, `WHATSAPP_API_TOKEN`

## Running Locally & Syncing Schema
1. Install dependencies: `npm install`
2. Push Drizzle PostgreSQL schema: `npx drizzle-kit push --config=src/db/drizzle.config.ts`
3. If deploying to Supabase PostgreSQL, also apply `supabase/migrations/001_taqvion_complete_schema.sql`, `002_row_level_security.sql`, and `003_complete_audit_hardening.sql`.
4. Start full-stack Express + Vite + WebSocket server on port 3000: `npm run dev`
5. Run automated tests: `npx tsx --test tests/*.test.ts`
