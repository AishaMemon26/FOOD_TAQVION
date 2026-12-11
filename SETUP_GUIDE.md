# TAQVION FOOD — Setup Guide

## Prerequisites
- Node.js 20+
- Cloud SQL PostgreSQL instance (or PostgreSQL 15+ / Supabase PostgreSQL)
- Firebase Authentication project (`firebase-applet-config.json`)
- Razorpay test or live API keys (optional for test mode; required for live payments)

## Environment Configuration
Copy `.env.example` to `.env` and populate:
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
- `FOUNDER_ADMIN_EMAIL` (set to the platform founder's verified Google email)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (server-side only)
- `VITE_RAZORPAY_KEY_ID` (public key ID for checkout widget)

## Running Locally
1. Install dependencies: `npm install`
2. Push Drizzle PostgreSQL schema: `npx drizzle-kit push --config=src/db/drizzle.config.ts`
3. Start full-stack Express + Vite + WebSocket server on port 3000: `npm run dev`
4. Run automated tests: `npx tsx --test tests/*.test.ts`
