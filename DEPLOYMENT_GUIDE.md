# TAQVION FOOD — Deployment Guide

## Production Build & Server Start
- Build frontend bundle: `npm run build`
- Start production Express + WebSocket server: `npm run start` (`tsx server.ts`)

## Production Checklist (Cloud Run / Node / Supabase)
1. Set `NODE_ENV=production` so `server.ts` serves `dist/` static assets, enforces live Razorpay signature verification, and rejects test-mode payment bypasses.
2. Configure Cloud SQL Unix socket host (`SQL_HOST`) and database credentials (`SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
3. Set `FOUNDER_ADMIN_EMAIL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in environment secrets, and register `https://<your-domain>/api/webhooks/razorpay` in Razorpay Dashboard for `payment.captured`, `payment.failed`, and `refund.processed`.
4. Add your production domain to Firebase Authentication **Authorized Domains** and enable multi-factor authentication (MFA) on the Founder account.
5. Note on Vercel: `server.ts` runs a unified Express + WebSocket server (`ws`) designed for persistent Node containers (Cloud Run / Railway / Render / VPS). If hosting frontend assets on Vercel, point API/WebSocket calls to your Node backend URL or run the full-stack container directly on Cloud Run.
