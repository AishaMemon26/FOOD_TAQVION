# TAQVION FOOD — Complete Project Audit, Security Hardening & Full-Stack Upgrade Walkthrough

This document summarizes the complete full-stack audit, database security hardening, four-panel operational upgrades, and verification results for **TAQVION FOOD** (Himatnagar & Sabarkantha, Gujarat).

---

## Part 1 — Complete Project Audit & Upgrade Status

| Panel / Domain | Audited Capabilities | Classification After Upgrade | Notes / External Config |
|---|---|---|---|
| **Customer Panel** | Restaurant discovery, GPS Haversine Near Me sorting, search, Veg/Non-Veg, cuisine, rating, price & open filters, customization, single-restaurant cart, coupons, COD & Razorpay verify, live tracking, OTP, cancel/refund rules, verified order reviews, HTML tax invoice, support tickets, favorites, addresses, notifications | **Fully Working** | Live Razorpay checkout requires `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `VITE_RAZORPAY_KEY_ID` (runs in explicit server-verified test mode when unset in dev). |
| **Authentication** | Google Sign-In, Email/Password sign up & login, Forgot Password reset, Mobile OTP (Firebase Phone Auth + reCAPTCHA), verified Founder UID claim lock | **Fully Working** | Mobile SMS delivery requires Phone provider enabled in Firebase Authentication Console. |
| **Founder / Super Admin Panel** | Distinct `founder` role (`faridamemon231@gmail.com`), security readiness strip, date-filtered KPIs (Monthly Revenue, Payment Failures, Overdue Subs, Open Complaints), onboarding approvals with rejection reason, owner email linking, commission & GST governance, subscription plans/reminders/renewals/expiry sweep, refunds, COD reconciliation, live rider GPS monitor, banners, categories, cuisines, user roles & audit logs | **Fully Working** | Founder identity locks to the first verified Firebase UID matching `FOUNDER_ADMIN_EMAIL`. MFA enforcement depends on enabling 2nd-factor enrollment in Firebase Auth. |
| **Restaurant Owner Panel** | Kitchen open/closed toggle, live order actions with custom prep time & rejection reason, Add/Edit/Delete/Sold-out menu CRUD (variants, add-ons, photos, discounts), full kitchen profile/logo/gallery/GPS/FSSAI/GST/bank mask editor, weekly/monthly/COD-vs-online financials, downloadable CSV financial report, review replies & review flagging | **Fully Working** | Real-time incoming order updates delivered over authenticated WebSocket channels. |
| **Delivery Partner Panel** | Approved + Online pool gating, atomic transaction order claiming, Reject / Release assignment, dual Google Maps navigation (Kitchen Pickup + Customer Drop), automatic `watchPosition` GPS sharing strictly during active deliveries (auto-stops on OTP delivery or cancellation), 4-digit OTP delivery, COD collection tracking, earnings & history | **Fully Working** | Requires approved partner account & browser geolocation permission. |
| **Database & Migrations** | Cloud SQL PostgreSQL live schema synced (`drizzle-kit push`), Supabase hardening migration (`003_complete_audit_hardening.sql`) enabling strict RLS across all 28 tables with performance indexes | **Fully Working** | Cloud SQL columns verified directly against `information_schema.columns`. |
| **Push & WhatsApp Alerts** | In-app real-time WebSocket notifications + database notification records | **Partially Working** (In-App Live; External Push Needs Keys) | External FCM/WhatsApp Cloud API dispatches require `FCM_SERVER_KEY` and `WHATSAPP_API_TOKEN`. |

---

# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Notification Ownership | `src/server/routes/customerRoutes.ts` | 58 | Broadcast notifications with `userId IS NULL` could be marked read across accounts or queried without explicit target-role filtering. | Medium | Fixed | Scoped `GET /api/auth/me` and `PATCH /api/notifications/:id/read` strictly to `userId = req.dbUser.id` or `userId IS NULL AND targetRole` matching the user's role. |
| Unverified Review Posting | `src/server/routes/customerRoutes.ts` | 1037 | Reviews could previously be submitted without verifying that the user owned a `delivered` order at that restaurant. | Medium | Fixed | Enforced server-side validation requiring a matching `delivered` order belonging to `req.dbUser.id` and blocked duplicate reviews per order. |
| Post-Delivery GPS Exposure | `src/server/routes/customerRoutes.ts` | 823 | `GET /api/orders/:id` could continue returning the delivery partner's coordinates after an order completed or was cancelled. | High | Fixed | Stripped `latestLocation` and partner `currentLat`/`currentLng` once an order reaches `delivered`, `cancelled`, or `refunded`. |
| Active-Only Partner GPS | `src/server/routes/deliveryRoutes.ts` | 524 | Location updates could be accepted without strictly requiring an active non-terminal assigned order while online. | High | Fixed | Blocked `POST /api/delivery-portal/location` unless partner is approved, online, and fulfilling an assigned active order. |
| Razorpay Verification & Production Guard | `src/server/routes/customerRoutes.ts` | 674 | Payment verification needed strict `razorpayOrderId` matching, duplicate capture short-circuiting, constant-time signature checks, and a production guard against test signatures. | High | Fixed | Added `paymentRow.razorpayOrderId` match validation, constant-time `crypto.timingSafeEqual`, and explicit `NODE_ENV === 'production'` rejection when live secret is missing. |
| Webhook Replay & Timing Attacks | `src/server/routes/customerRoutes.ts` | 1215 | Missing `x-razorpay-event-id` used non-deterministic timestamps allowing retries to bypass deduplication, and signature comparison was non-constant-time. | High | Fixed | Replaced random fallback with deterministic SHA-256 payload hashing (`sha256_<hash>`), fail-closed missing secret (503), and constant-time HMAC verification. |
| Founder Privilege Separation | `src/middleware/auth.ts` & `src/server/routes/adminRoutes.ts` | 40 / 668 | Sensitive governance operations (subscription plans, financial refunds, global commission/GST settings, user roles, banners) were not explicitly isolated to the verified Founder role (`founder`). | High | Fixed | Introduced distinct `'founder'` role, single verified UID bootstrap lock (`isFounderVerified`), `requireFounder` middleware on sensitive endpoints, and protection preventing Founder demotion/suspension. |
| Database RLS Coverage | `supabase/migrations/003_complete_audit_hardening.sql` | 53 | New audit columns and newly added tables needed idempotent PostgreSQL migration and verified strict RLS coverage across all 28 tables. | High | Fixed | Added strict owner/role RLS policies on all 28 tables with zero permissive `USING(true)` policies on private tables. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Token Verification | `src/middleware/auth.ts` | Every protected API route and WebSocket connection verifies authentic Firebase ID tokens via `firebase-admin` before resolving the database user. |
| Server-Side Pricing & Subscription Gate | `src/server/routes/customerRoutes.ts` | Dish prices, variant deltas, add-on prices, coupons, delivery fee, and dynamic GST are recalculated exclusively on the server; orders are blocked if the restaurant's subscription is expired. |
| Parameterized Queries | `src/server/routes/*.ts` | All PostgreSQL queries use Drizzle ORM parameterized builders (`eq`, `and`, `inArray`) with zero string-interpolated SQL. |
| Atomic Delivery Claim & OTP | `src/server/routes/deliveryRoutes.ts` | Rider claiming uses a single transactional `UPDATE ... WHERE delivery_partner_id IS NULL`; completion enforces 4-digit customer OTP match. |

---

## PoC Verification

### Unverified Cross-User Notification Modification
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Account Access Check |
| Impact | Medium |
| Affected File | `src/server/routes/customerRoutes.ts:1168` |
| Test Scenario | Authenticated customer `A` sends `PATCH /api/notifications/99/read` targeting a notification belonging to user `B` or role `founder`. |

#### How It Was Fixed
Added compound ownership and role-target scoping inside the `UPDATE` `WHERE` clause so only rows owned by `req.dbUser.id` or role-broadcast rows targeting the caller's exact role can be modified.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PATCH /api/notifications/99/read` passes `requireAuth` | `req.dbUser` resolves to customer `A` |
| 2 | Drizzle executes `.where(and(eq(id, 99), or(eq(userId, A.id), and(isNull(userId), inArray(targetRole, ['customer'])))))` | Notification `99` matches neither condition |
| 3 | `updated.length === 0` returns HTTP `404` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Notifications owned by other users or restricted to other roles cannot be read or modified across account boundaries.

### Tampered Razorpay Payment & Webhook Replay
#### Summary
| Field | Value |
|---|---|
| Issue Type | Payment Signature Bypass & Webhook Replay |
| Impact | High |
| Affected File | `src/server/routes/customerRoutes.ts:674` & `src/server/routes/customerRoutes.ts:1215` |
| Test Scenario | Attacker sends `POST /api/payments/razorpay/verify` with a mismatched `razorpayOrderId` or forged signature, or replays `POST /api/webhooks/razorpay` without an event header. |

#### How It Was Fixed
Enforced exact `paymentRow.razorpayOrderId === razorpayOrderId` matching, constant-time `crypto.timingSafeEqual` comparison, `NODE_ENV === 'production'` rejection of test signatures, and deterministic SHA-256 deduplication keys stored in `payment_webhook_events`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Verify endpoint receives forged signature or mismatched order ID | Input enters `customerRoutes.ts:674` |
| 2 | `paymentRow.razorpayOrderId !== razorpayOrderId` or `!safeTimingEqualHex(expectedSig, razorpaySignature)` triggers | Marks payment `failed` and returns HTTP `400` |
| 3 | Replayed webhook hashes raw payload via SHA-256 (`sha256_<hash>`) and hits `paymentWebhookEvents` lookup | Returns `{ status: 'duplicate_ignored' }` |

#### Conclusion
**Fix Verified** - Neither forged client payment payloads nor replayed webhooks can mark an unpaid order as paid.

### Non-Founder Privilege Escalation on Platform Governance
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Escalation Boundary |
| Impact | High |
| Affected File | `src/server/routes/adminRoutes.ts:668` & `src/middleware/auth.ts:197` |
| Test Scenario | A standard `admin` or `customer` user sends `POST /api/admin/users/1/role`, `POST /api/admin/refunds/5/process`, or `PATCH /api/admin/settings`. |

#### How It Was Fixed
Added `requireFounder` middleware checking `isFounderPrivileged(req.dbUser.role)` (`'founder' | 'super_admin'`), separated verified Founder bootstrap lock (`isFounderVerified`), and blocked demotion or deactivation of the verified Founder record.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `/api/admin/settings` or `/api/admin/users/:id/role` | Enters `requireAuth` then `requireFounder` |
| 2 | `isFounderPrivileged('admin')` evaluates to `false` | Middleware rejects before route handler |
| 3 | Response returns HTTP `403` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only the verified platform Founder can modify subscription pricing, issue financial refunds, alter global commission/GST settings, or change user roles.
