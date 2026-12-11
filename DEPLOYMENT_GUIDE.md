# TAQVION FOOD — Deployment Guide

## Production Build & Server Start
- Build frontend bundle: `npm run build`
- Start production Express + WebSocket server: `npm run start` (`tsx server.ts`)

## Cloud Run / Node Hosting Checklist
1. Ensure `NODE_ENV=production` is set so `server.ts` serves `dist/` static files and SPA fallback routes.
2. Configure Cloud SQL Unix socket host (`SQL_HOST`) and runtime credentials (`SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
3. Set `FOUNDER_ADMIN_EMAIL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` as secret environment variables.
4. Register your production domain in Firebase Authentication Authorized Domains so `signInWithPopup` works without origin errors.
