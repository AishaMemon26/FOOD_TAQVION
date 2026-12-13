import { Router } from 'express';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  appSettings,
  auditLogs,
  banners,
  coupons,
  cuisines,
  deliveryLocations,
  deliveryPartners,
  deliveryZones,
  foodCategories,
  notifications,
  orderStatusHistory,
  orders,
  payments,
  refunds,
  restaurantApplications,
  restaurantSubscriptions,
  restaurants,
  reviews,
  subscriptionPayments,
  subscriptionPlans,
  supportTickets,
  users,
} from '../../db/schema.ts';
import {
  FOUNDER_EMAIL,
  isFounderPrivileged,
  requireAuth,
  requireFounder,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { broadcastEvent } from '../realtime.ts';

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireRoles('admin', 'super_admin', 'founder'));

async function logAdminAction(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown>,
) {
  await db.insert(auditLogs).values({
    actorUserId: req.dbUser!.id,
    actorEmail: req.dbUser!.email,
    actorRole: req.dbUser!.role,
    action,
    entityType,
    entityId: String(entityId),
    detailsJson: JSON.stringify(details),
  });
}

adminRoutes.get('/overview', async (req: AuthRequest, res) => {
  try {
    const fromParam = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : null;
    const toParam = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : null;
    const isFounder = isFounderPrivileged(req.dbUser!.role);

    const [
      allUsers,
      allRestaurants,
      allApplications,
      allOrders,
      allPartners,
      allPlans,
      allSubscriptions,
      allSubPayments,
      allCoupons,
      allZones,
      allBanners,
      allRefunds,
      allTickets,
      allReviews,
      allPayments,
      allLogs,
      allCategories,
      allCuisines,
      settingsList,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(restaurants).orderBy(desc(restaurants.createdAt)),
      db.select().from(restaurantApplications).orderBy(desc(restaurantApplications.createdAt)),
      db.select().from(orders).orderBy(desc(orders.createdAt)).limit(250),
      db.select().from(deliveryPartners).orderBy(desc(deliveryPartners.createdAt)),
      db.select().from(subscriptionPlans).orderBy(subscriptionPlans.priceInr),
      db.select().from(restaurantSubscriptions).orderBy(desc(restaurantSubscriptions.createdAt)),
      db.select().from(subscriptionPayments).orderBy(desc(subscriptionPayments.createdAt)),
      db.select().from(coupons).orderBy(desc(coupons.createdAt)),
      db.select().from(deliveryZones).orderBy(deliveryZones.id),
      db.select().from(banners).orderBy(banners.displayOrder),
      db.select().from(refunds).orderBy(desc(refunds.createdAt)),
      db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)),
      db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(60),
      db.select().from(payments).orderBy(desc(payments.createdAt)).limit(150),
      isFounder
        ? db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100)
        : Promise.resolve([]),
      db.select().from(foodCategories).orderBy(foodCategories.displayOrder),
      db.select().from(cuisines).orderBy(cuisines.displayOrder),
      db.select().from(appSettings),
    ]);

    const filteredOrders = allOrders.filter((o) => {
      const created = new Date(o.createdAt);
      if (fromParam && !Number.isNaN(fromParam.getTime()) && created < fromParam) return false;
      if (toParam && !Number.isNaN(toParam.getTime())) {
        const endOfDay = new Date(toParam);
        endOfDay.setHours(23, 59, 59, 999);
        if (created > endOfDay) return false;
      }
      return true;
    });

    const activeOrderIds = filteredOrders
      .filter((o) => ['delivery_partner_assigned', 'picked_up', 'on_the_way'].includes(o.status))
      .map((o) => o.id);
    const activeLocations =
      activeOrderIds.length > 0
        ? await db
            .select()
            .from(deliveryLocations)
            .where(inArray(deliveryLocations.orderId, activeOrderIds))
            .orderBy(desc(deliveryLocations.recordedAt))
            .limit(40)
        : [];

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const todayOrders = filteredOrders.filter((o) => new Date(o.createdAt) >= todayStart);
    const subscriptionRevenueInr = allSubPayments
      .filter((p) => p.paymentStatus === 'paid')
      .reduce((sum, p) => sum + p.amountInr, 0);

    const monthlySubRevenueInr = allSubPayments
      .filter((p) => p.paymentStatus === 'paid' && p.paidAt && new Date(p.paidAt) >= monthStart)
      .reduce((sum, p) => sum + p.amountInr, 0);

    const monthlyOrderGmvInr = filteredOrders
      .filter(
        (o) =>
          o.status !== 'cancelled' &&
          o.status !== 'refunded' &&
          new Date(o.createdAt) >= monthStart,
      )
      .reduce((sum, o) => sum + o.grandTotalInr, 0);

    const kpis = {
      totalCustomers: allUsers.filter((u) => u.role === 'customer').length,
      totalRestaurants: allRestaurants.length,
      activeRestaurants: allRestaurants.filter((r) => r.isApproved && r.status === 'approved').length,
      pendingApplications:
        allApplications.filter((a) => ['submitted', 'under_review'].includes(a.status)).length +
        allPartners.filter((p) => p.approvalStatus === 'pending').length,
      totalOrders: filteredOrders.length,
      todayOrders: todayOrders.length,
      completedOrders: filteredOrders.filter((o) => o.status === 'delivered').length,
      cancelledOrders: filteredOrders.filter((o) => o.status === 'cancelled').length,
      totalPartners: allPartners.length,
      activePartners: allPartners.filter((p) => p.isApproved && p.isOnline).length,
      subscriptionRevenueInr,
      monthlyRevenueInr: monthlySubRevenueInr + monthlyOrderGmvInr,
      monthlyOrderGmvInr,
      monthlySubRevenueInr,
      overdueSubscriptions: allSubscriptions.filter(
        (s) =>
          s.status === 'expired' ||
          s.status === 'grace_period' ||
          ['overdue', 'unpaid'].includes(s.paymentStatus),
      ).length,
      pendingSubscriptions: allSubscriptions.filter((s) =>
        ['overdue', 'unpaid', 'pending'].includes(s.paymentStatus),
      ).length,
      paymentFailures: allPayments.filter((p) => p.status === 'failed').length,
      openComplaints: allTickets.filter((t) => ['open', 'in_progress'].includes(t.status)).length,
      orderGrossVolumeInr: filteredOrders
        .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
        .reduce((sum, o) => sum + o.grandTotalInr, 0),
    };

    res.json({
      isFounder,
      securityStatus: {
        founderEmail: FOUNDER_EMAIL,
        founderVerified: Boolean(req.dbUser!.isFounderVerified),
        mfaEnrolled: Boolean(req.dbUser!.mfaEnrolled),
        founderClaimedAt: req.dbUser!.founderClaimedAt,
        razorpayConfigured: Boolean(process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']),
        webhookSecretConfigured: Boolean(process.env['RAZORPAY_WEBHOOK_SECRET']),
        instantUpiFallbackActive: !Boolean(
          process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET'],
        ),
      },
      kpis,
      users: allUsers,
      restaurants: allRestaurants,
      applications: allApplications,
      orders: filteredOrders,
      deliveryPartners: allPartners,
      activeLocations,
      subscriptionPlans: allPlans,
      subscriptions: allSubscriptions,
      subscriptionPayments: allSubPayments,
      coupons: allCoupons,
      zones: allZones,
      banners: allBanners,
      refunds: allRefunds,
      tickets: allTickets,
      reviews: allReviews,
      payments: allPayments,
      auditLogs: allLogs,
      categories: allCategories,
      cuisines: allCuisines,
      settings: Object.fromEntries(settingsList.map((s) => [s.key, s.value])),
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Unable to load admin console.' });
  }
});

// Founder-only Security Status Endpoint
adminRoutes.get('/security-status', requireFounder, async (req: AuthRequest, res) => {
  const verifiedFounders = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      isFounderVerified: users.isFounderVerified,
      mfaEnrolled: users.mfaEnrolled,
      founderClaimedAt: users.founderClaimedAt,
    })
    .from(users)
    .where(eq(users.isFounderVerified, true));

  res.json({
    founderEmailPolicy: FOUNDER_EMAIL,
    currentActorRole: req.dbUser!.role,
    verifiedFounders,
    integrations: {
      razorpayLiveConfigured: Boolean(process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']),
      razorpayWebhookConfigured: Boolean(process.env['RAZORPAY_WEBHOOK_SECRET']),
      googleMapsConfigured: Boolean(process.env['VITE_GOOGLE_MAPS_API_KEY']),
      fcmConfigured: Boolean(process.env['FCM_SERVER_KEY']),
      whatsappConfigured: Boolean(process.env['WHATSAPP_API_TOKEN']),
    },
  });
});

// Approve / Reject Restaurant Application
adminRoutes.post('/applications/:id/review', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const { decision, rejectionReason, planId } = req.body as {
      decision?: 'approved' | 'rejected';
      rejectionReason?: string;
      planId?: number;
    };

    const rows = await db
      .select()
      .from(restaurantApplications)
      .where(eq(restaurantApplications.id, appId))
      .limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const app = rows[0];

    if (decision === 'rejected') {
      const reasonText = rejectionReason?.trim() || 'Incomplete verification documents';
      await db
        .update(restaurantApplications)
        .set({
          status: 'rejected',
          rejectionReason: reasonText,
          reviewedByUserId: req.dbUser!.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(restaurantApplications.id, appId));
      if (app.applicantUserId) {
        await db.insert(notifications).values({
          userId: app.applicantUserId,
          targetRole: 'customer',
          title: `Application Update: ${app.restaurantName}`,
          body: `Application rejected: ${reasonText}`,
          type: 'onboarding',
          referenceId: String(appId),
        });
      }
      await logAdminAction(req, 'reject_restaurant_application', 'restaurant_application', appId, {
        reason: reasonText,
      });
      res.json({ ok: true, status: 'rejected' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      await tx
        .update(restaurantApplications)
        .set({
          status: 'approved',
          reviewedByUserId: req.dbUser!.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(restaurantApplications.id, appId));

      if (app.applicantUserId) {
        const ownerUser = await tx
          .select()
          .from(users)
          .where(eq(users.id, app.applicantUserId))
          .limit(1);
        if (ownerUser.length > 0 && ownerUser[0].role === 'customer') {
          await tx
            .update(users)
            .set({ role: 'restaurant_owner', updatedAt: new Date() })
            .where(eq(users.id, app.applicantUserId));
        }
      }

      const slugBase = app.restaurantName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const slug = `${slugBase}-${Date.now().toString().slice(-4)}`;

      const [newRest] = await tx
        .insert(restaurants)
        .values({
          ownerUserId: app.applicantUserId,
          name: app.restaurantName,
          slug,
          description: `${app.cuisine} kitchen in ${app.city}, ${app.district}.`,
          cuisine: app.cuisine,
          category: app.category,
          phone: app.mobile,
          email: app.email,
          address: app.address,
          city: app.city,
          district: app.district,
          postalCode: app.postalCode,
          lat: app.lat,
          lng: app.lng,
          openingHours: app.openingHours,
          coverImageUrl: '/src/assets/images/dish_signature_thali_1797004637493.jpg',
          isOpen: true,
          isApproved: true,
          status: 'approved',
          deliveryMode: 'platform',
          fssaiNumber: app.fssaiNumber,
          bankAccountMask: app.bankAccountMask,
          commissionRate: 0,
        })
        .returning();

      const chosenPlans = planId
        ? await tx.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, Number(planId))).limit(1)
        : await tx.select().from(subscriptionPlans).limit(1);

      if (chosenPlans.length > 0) {
        const plan = chosenPlans[0];
        const now = new Date();
        const expiryDate = new Date(now.getTime() + plan.durationDays * 86400000);
        const graceEndDate = new Date(expiryDate.getTime() + plan.gracePeriodDays * 86400000);
        await tx.insert(restaurantSubscriptions).values({
          restaurantId: newRest.id,
          planId: plan.id,
          status: 'active',
          paymentStatus: 'pending',
          startDate: now,
          expiryDate,
          graceEndDate,
          amountInr: plan.priceInr,
        });
      }

      if (app.applicantUserId) {
        await tx.insert(notifications).values({
          userId: app.applicantUserId,
          targetRole: 'restaurant_owner',
          title: `${app.restaurantName} Approved!`,
          body: 'Your restaurant partner portal is now active on TAQVION FOOD.',
          type: 'onboarding',
          referenceId: String(newRest.id),
        });
      }

      return newRest;
    });

    await logAdminAction(req, 'approve_restaurant_application', 'restaurant', result.id, {
      applicationId: appId,
      restaurantName: result.name,
    });

    res.json({ ok: true, restaurant: result });
  } catch (error) {
    console.error('Review application failed:', error);
    res.status(500).json({ error: 'Unable to review application.' });
  }
});

// Create Restaurant Manually
adminRoutes.post('/restaurants', async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name ?? '').trim();
    const address = String(body.address ?? '').trim();
    if (!name || !address) {
      res.status(400).json({ error: 'Name and address are required.' });
      return;
    }

    let ownerUserId: number | null = body.ownerUserId ? Number(body.ownerUserId) : null;
    if (!ownerUserId && typeof body.ownerEmail === 'string' && body.ownerEmail.trim()) {
      const matched = await db
        .select()
        .from(users)
        .where(eq(users.email, body.ownerEmail.trim().toLowerCase()))
        .limit(1);
      if (matched.length > 0) {
        ownerUserId = matched[0].id;
        if (matched[0].role === 'customer') {
          await db
            .update(users)
            .set({ role: 'restaurant_owner', updatedAt: new Date() })
            .where(eq(users.id, matched[0].id));
        }
      }
    }

    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`;
    const [created] = await db
      .insert(restaurants)
      .values({
        ownerUserId,
        name,
        slug,
        description: String(body.description ?? '').trim(),
        cuisine: String(body.cuisine ?? 'Gujarati').trim(),
        category: String(body.category ?? 'Restaurant').trim(),
        phone: String(body.phone ?? '').trim(),
        email: String(body.email ?? '').trim(),
        address,
        city: String(body.city ?? 'Himatnagar').trim(),
        district: String(body.district ?? 'Sabarkantha').trim(),
        postalCode: String(body.postalCode ?? '383001').trim(),
        coverImageUrl: String(
          body.coverImageUrl ?? '/src/assets/images/dish_signature_thali_1797004637493.jpg',
        ),
        minOrderAmount: Number(body.minOrderAmount ?? 129),
        deliveryFee: Number(body.deliveryFee ?? 25),
        isVegOnly: Boolean(body.isVegOnly),
        isOpen: true,
        isApproved: true,
        status: 'approved',
        deliveryMode: String(body.deliveryMode ?? 'platform'),
        fssaiNumber: String(body.fssaiNumber ?? '').trim(),
        commissionRate: Number(body.commissionRate ?? 0),
      })
      .returning();

    await logAdminAction(req, 'create_restaurant', 'restaurant', created.id, { name, ownerUserId });
    res.status(201).json({ restaurant: created });
  } catch (error) {
    console.error('Manual restaurant create failed:', error);
    res.status(500).json({ error: 'Unable to create restaurant.' });
  }
});

adminRoutes.patch('/restaurants/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Record<string, unknown>;
    const existing = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }
    const r = existing[0];
    const nextStatus = typeof body.status === 'string' ? body.status : r.status;

    let resolvedOwnerId = body.ownerUserId ? Number(body.ownerUserId) : r.ownerUserId;
    if (typeof body.ownerEmail === 'string' && body.ownerEmail.trim()) {
      const matched = await db
        .select()
        .from(users)
        .where(eq(users.email, body.ownerEmail.trim().toLowerCase()))
        .limit(1);
      if (matched.length === 0) {
        res.status(404).json({ error: `No registered user found with email ${body.ownerEmail}` });
        return;
      }
      resolvedOwnerId = matched[0].id;
      if (matched[0].role === 'customer') {
        await db
          .update(users)
          .set({ role: 'restaurant_owner', updatedAt: new Date() })
          .where(eq(users.id, matched[0].id));
      }
    }

    // Only Founder/Super Admin may adjust platform commission rates on a restaurant
    const nextCommission =
      body.commissionRate !== undefined && isFounderPrivileged(req.dbUser!.role)
        ? Number(body.commissionRate)
        : r.commissionRate;

    const updated = await db
      .update(restaurants)
      .set({
        status: nextStatus,
        isApproved: nextStatus === 'approved',
        isOpen: body.isOpen !== undefined ? Boolean(body.isOpen) : nextStatus === 'approved' ? r.isOpen : false,
        deliveryMode: typeof body.deliveryMode === 'string' ? body.deliveryMode : r.deliveryMode,
        commissionRate: nextCommission,
        ownerUserId: resolvedOwnerId,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, id))
      .returning();

    await logAdminAction(req, 'update_restaurant', 'restaurant', id, {
      status: nextStatus,
      ownerUserId: resolvedOwnerId,
    });
    res.json({ restaurant: updated[0] });
  } catch (error) {
    console.error('Update restaurant failed:', error);
    res.status(500).json({ error: 'Unable to update restaurant.' });
  }
});

// Approve / Reject / Suspend Delivery Partner
adminRoutes.post('/delivery-partners/:id/review', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { decision, reason } = req.body as {
      decision?: 'approved' | 'rejected' | 'suspended';
      reason?: string;
    };
    const found = await db.select().from(deliveryPartners).where(eq(deliveryPartners.id, id)).limit(1);
    if (found.length === 0) {
      res.status(404).json({ error: 'Partner not found.' });
      return;
    }
    const partner = found[0];
    const nextStatus = decision ?? 'approved';
    const [updated] = await db
      .update(deliveryPartners)
      .set({
        approvalStatus: nextStatus,
        isApproved: nextStatus === 'approved',
        isOnline: nextStatus === 'approved' ? partner.isOnline : false,
        updatedAt: new Date(),
      })
      .where(eq(deliveryPartners.id, id))
      .returning();

    if (nextStatus === 'approved' && partner.userId) {
      const u = await db.select().from(users).where(eq(users.id, partner.userId)).limit(1);
      if (u.length > 0 && u[0].role === 'customer') {
        await db
          .update(users)
          .set({ role: 'delivery_partner', updatedAt: new Date() })
          .where(eq(users.id, partner.userId));
      }
    }

    if (partner.userId) {
      await db.insert(notifications).values({
        userId: partner.userId,
        targetRole: nextStatus === 'approved' ? 'delivery_partner' : 'customer',
        title: `Delivery Partner Status: ${nextStatus.toUpperCase()}`,
        body:
          nextStatus === 'approved'
            ? 'Your delivery partner profile is approved. You can now go online.'
            : reason?.trim() || `Your delivery partner profile status changed to ${nextStatus}.`,
        type: 'onboarding',
        referenceId: String(id),
      });
    }

    await logAdminAction(req, `partner_${nextStatus}`, 'delivery_partner', id, {
      fullName: partner.fullName,
      reason: reason ?? '',
    });
    res.json({ partner: updated });
  } catch (error) {
    console.error('Review partner failed:', error);
    res.status(500).json({ error: 'Unable to update delivery partner.' });
  }
});

// Manual Order Assignment / Reassignment
adminRoutes.post('/orders/:id/assign-partner', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const partnerId = Number((req.body as { partnerId?: number }).partnerId);
    const [ordRows, partnerRows] = await Promise.all([
      db.select().from(orders).where(eq(orders.id, orderId)).limit(1),
      db.select().from(deliveryPartners).where(eq(deliveryPartners.id, partnerId)).limit(1),
    ]);

    if (ordRows.length === 0 || partnerRows.length === 0) {
      res.status(404).json({ error: 'Order or partner not found.' });
      return;
    }

    const ord = ordRows[0];
    const partner = partnerRows[0];
    if (!partner.isApproved) {
      res.status(400).json({ error: 'Cannot assign unapproved delivery partner.' });
      return;
    }

    const nextStatus = ['order_placed', 'restaurant_accepted', 'preparing', 'ready_for_pickup'].includes(
      ord.status,
    )
      ? 'delivery_partner_assigned'
      : ord.status;

    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({
          deliveryPartnerId: partner.id,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));

      await tx.insert(orderStatusHistory).values({
        orderId,
        fromStatus: ord.status,
        toStatus: nextStatus,
        changedByUserId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        note: `Admin assigned ${partner.fullName} (${partner.vehicleNumber})`,
      });
    });

    await logAdminAction(req, 'manual_assign_delivery', 'order', orderId, { partnerId });
    broadcastEvent(
      [`order:${orderId}`, `user:${ord.customerUserId}`, 'role:delivery_partner', 'role:founder'],
      'partner:assigned',
      { orderId, partnerId, partnerName: partner.fullName },
    );

    res.json({ ok: true });
  } catch (error) {
    console.error('Manual assignment failed:', error);
    res.status(500).json({ error: 'Unable to assign delivery partner.' });
  }
});

// Subscription Plans, Payments, Reminders & Expiry Checks (Founder-exclusive pricing & plans)
adminRoutes.post('/subscriptions/plans', requireFounder, async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      name?: string;
      billingCycle?: string;
      priceInr?: number;
      durationDays?: number;
      gracePeriodDays?: number;
      features?: string[];
    };
    if (!body.name?.trim() || !body.priceInr) {
      res.status(400).json({ error: 'Plan name and price are required.' });
      return;
    }
    const [plan] = await db
      .insert(subscriptionPlans)
      .values({
        name: body.name.trim(),
        billingCycle: body.billingCycle || 'monthly',
        priceInr: Number(body.priceInr),
        durationDays: Number(body.durationDays ?? 30),
        gracePeriodDays: Number(body.gracePeriodDays ?? 5),
        featuresJson: JSON.stringify(body.features ?? []),
      })
      .returning();

    await logAdminAction(req, 'create_subscription_plan', 'subscription_plan', plan.id, {
      name: plan.name,
      priceInr: plan.priceInr,
    });
    res.status(201).json({ plan });
  } catch (error) {
    console.error('Create plan failed:', error);
    res.status(500).json({ error: 'Unable to create plan.' });
  }
});

adminRoutes.patch('/subscriptions/plans/:id', requireFounder, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, id)).limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const [updated] = await db
      .update(subscriptionPlans)
      .set({
        name: typeof body.name === 'string' ? body.name.trim() : existing[0].name,
        priceInr: body.priceInr !== undefined ? Number(body.priceInr) : existing[0].priceInr,
        durationDays:
          body.durationDays !== undefined ? Number(body.durationDays) : existing[0].durationDays,
        gracePeriodDays:
          body.gracePeriodDays !== undefined
            ? Number(body.gracePeriodDays)
            : existing[0].gracePeriodDays,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing[0].isActive,
      })
      .where(eq(subscriptionPlans.id, id))
      .returning();

    await logAdminAction(req, 'update_subscription_plan', 'subscription_plan', id, body);
    res.json({ plan: updated });
  } catch (error) {
    console.error('Update plan failed:', error);
    res.status(500).json({ error: 'Unable to update subscription plan.' });
  }
});

adminRoutes.post('/subscriptions/:id/verify-payment', requireFounder, async (req: AuthRequest, res) => {
  try {
    const subId = Number(req.params.id);
    const { paymentMethod, notes } = req.body as { paymentMethod?: string; notes?: string };
    const rows = await db
      .select()
      .from(restaurantSubscriptions)
      .where(eq(restaurantSubscriptions.id, subId))
      .limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Subscription not found.' });
      return;
    }
    const sub = rows[0];
    const planRows = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, sub.planId))
      .limit(1);
    const plan = planRows[0];
    const now = new Date();
    const nextExpiry = new Date(now.getTime() + (plan?.durationDays ?? 30) * 86400000);
    const nextGrace = new Date(nextExpiry.getTime() + (plan?.gracePeriodDays ?? 5) * 86400000);

    await db.transaction(async (tx) => {
      await tx
        .update(restaurantSubscriptions)
        .set({
          status: 'active',
          paymentStatus: 'paid',
          startDate: now,
          expiryDate: nextExpiry,
          graceEndDate: nextGrace,
          updatedAt: now,
        })
        .where(eq(restaurantSubscriptions.id, subId));

      await tx.insert(subscriptionPayments).values({
        subscriptionId: subId,
        restaurantId: sub.restaurantId,
        amountInr: sub.amountInr,
        paymentMethod: paymentMethod || 'upi',
        paymentStatus: 'paid',
        receiptNumber: `TAQ-SUB-${Date.now().toString().slice(-6)}`,
        verifiedByUserId: req.dbUser!.id,
        notes: notes?.trim() || 'Verified by TAQVION Founder',
        paidAt: now,
      });

      await tx
        .update(restaurants)
        .set({ status: 'approved', isApproved: true, updatedAt: now })
        .where(eq(restaurants.id, sub.restaurantId));
    });

    await logAdminAction(req, 'verify_subscription_payment', 'restaurant_subscription', subId, {
      amountInr: sub.amountInr,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Verify subscription payment failed:', error);
    res.status(500).json({ error: 'Unable to verify subscription payment.' });
  }
});

adminRoutes.post('/subscriptions/:id/send-reminder', async (req: AuthRequest, res) => {
  try {
    const subId = Number(req.params.id);
    const rows = await db
      .select()
      .from(restaurantSubscriptions)
      .where(eq(restaurantSubscriptions.id, subId))
      .limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Subscription not found.' });
      return;
    }
    const sub = rows[0];
    const restRows = await db.select().from(restaurants).where(eq(restaurants.id, sub.restaurantId)).limit(1);
    const rest = restRows[0];

    await db
      .update(restaurantSubscriptions)
      .set({ reminderSentAt: new Date(), updatedAt: new Date() })
      .where(eq(restaurantSubscriptions.id, subId));

    if (rest?.ownerUserId) {
      await db.insert(notifications).values({
        userId: rest.ownerUserId,
        targetRole: 'restaurant_owner',
        title: 'Subscription Renewal Reminder',
        body: `Your TAQVION subscription (₹${sub.amountInr}) is due on ${new Date(sub.expiryDate).toLocaleDateString('en-IN')}. Renew to avoid ordering pause.`,
        type: 'billing',
        referenceId: String(subId),
      });
    }

    await logAdminAction(req, 'send_subscription_reminder', 'restaurant_subscription', subId, {
      restaurantId: sub.restaurantId,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Send reminder failed:', error);
    res.status(500).json({ error: 'Unable to send reminder.' });
  }
});

adminRoutes.post('/subscriptions/check-expiries', async (req: AuthRequest, res) => {
  try {
    const subs = await db.select().from(restaurantSubscriptions);
    const now = new Date();
    let updatedCount = 0;

    for (const sub of subs) {
      if (sub.status === 'cancelled') continue;
      if (now > new Date(sub.graceEndDate) && sub.status !== 'expired') {
        await db
          .update(restaurantSubscriptions)
          .set({ status: 'expired', paymentStatus: 'overdue', updatedAt: now })
          .where(eq(restaurantSubscriptions.id, sub.id));
        updatedCount++;
      } else if (
        now > new Date(sub.expiryDate) &&
        now <= new Date(sub.graceEndDate) &&
        sub.status === 'active'
      ) {
        await db
          .update(restaurantSubscriptions)
          .set({ status: 'grace_period', paymentStatus: 'overdue', updatedAt: now })
          .where(eq(restaurantSubscriptions.id, sub.id));
        updatedCount++;
      }
    }

    await logAdminAction(req, 'check_subscription_expiries', 'system', 'subscriptions', {
      updatedCount,
    });
    res.json({ ok: true, updatedCount });
  } catch (error) {
    console.error('Check expiries failed:', error);
    res.status(500).json({ error: 'Unable to check expiries.' });
  }
});

// Refunds (Founder-exclusive financial approval)
adminRoutes.post('/refunds/:id/process', requireFounder, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { decision } = req.body as { decision?: 'refunded' | 'rejected' };
    const rows = await db.select().from(refunds).where(eq(refunds.id, id)).limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Refund not found.' });
      return;
    }
    const ref = rows[0];
    const nextStatus = decision === 'rejected' ? 'rejected' : 'refunded';

    await db.transaction(async (tx) => {
      await tx
        .update(refunds)
        .set({
          status: nextStatus,
          processedByUserId: req.dbUser!.id,
          razorpayRefundId: nextStatus === 'refunded' ? `rfnd_${Date.now()}` : '',
          updatedAt: new Date(),
        })
        .where(eq(refunds.id, id));

      if (nextStatus === 'refunded') {
        await tx
          .update(orders)
          .set({ status: 'refunded', paymentStatus: 'refunded', updatedAt: new Date() })
          .where(eq(orders.id, ref.orderId));
        await tx.insert(orderStatusHistory).values({
          orderId: ref.orderId,
          fromStatus: 'refund_processing',
          toStatus: 'refunded',
          changedByUserId: req.dbUser!.id,
          actorRole: req.dbUser!.role,
          note: `Refund ₹${ref.amountInr} completed`,
        });
      }
    });

    await logAdminAction(req, `refund_${nextStatus}`, 'refund', id, { orderId: ref.orderId });
    res.json({ ok: true, status: nextStatus });
  } catch (error) {
    console.error('Process refund failed:', error);
    res.status(500).json({ error: 'Unable to process refund.' });
  }
});

adminRoutes.post('/payments/:id/reconcile-cod', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db
    .update(payments)
    .set({ codReconciled: true, status: 'cod_collected', updatedAt: new Date() })
    .where(eq(payments.id, id));
  await logAdminAction(req, 'reconcile_cod_payment', 'payment', id, {});
  res.json({ ok: true });
});

adminRoutes.post('/tickets/:id/reply', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { adminReply, status } = req.body as { adminReply?: string; status?: string };
  await db
    .update(supportTickets)
    .set({
      adminReply: adminReply?.trim() ?? '',
      status: status || 'resolved',
      updatedAt: new Date(),
    })
    .where(eq(supportTickets.id, id));
  await logAdminAction(req, 'reply_support_ticket', 'support_ticket', id, { status });
  res.json({ ok: true });
});

// Coupons, Zones, Banners, Categories, Cuisines
adminRoutes.post('/coupons', async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const code = String(body.code ?? '').trim().toUpperCase();
    const title = String(body.title ?? '').trim();
    if (!code || !title) {
      res.status(400).json({ error: 'Coupon code and title required.' });
      return;
    }
    const [created] = await db
      .insert(coupons)
      .values({
        code,
        title,
        description: String(body.description ?? '').trim(),
        discountType: String(body.discountType ?? 'flat'),
        discountValue: Number(body.discountValue ?? 50),
        minOrderInr: Number(body.minOrderInr ?? 199),
        maxDiscountInr: Number(body.maxDiscountInr ?? 100),
      })
      .returning();
    await logAdminAction(req, 'create_coupon', 'coupon', created.id, { code });
    res.status(201).json({ coupon: created });
  } catch (error) {
    console.error('Create coupon failed:', error);
    res.status(500).json({ error: 'Could not create coupon.' });
  }
});

adminRoutes.delete('/coupons/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db.delete(coupons).where(eq(coupons.id, id));
  await logAdminAction(req, 'delete_coupon', 'coupon', id, {});
  res.json({ ok: true });
});

adminRoutes.post('/zones', async (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown>;
  const [created] = await db
    .insert(deliveryZones)
    .values({
      name: String(body.name ?? 'New Zone').trim(),
      city: String(body.city ?? 'Himatnagar').trim(),
      district: String(body.district ?? 'Sabarkantha').trim(),
      centerLat: Number(body.centerLat ?? 23.5969),
      centerLng: Number(body.centerLng ?? 72.963),
      radiusKm: Number(body.radiusKm ?? 10),
      baseDeliveryFeeInr: Number(body.baseDeliveryFeeInr ?? 25),
      perKmFeeInr: Number(body.perKmFeeInr ?? 6),
      minOrderInr: Number(body.minOrderInr ?? 99),
    })
    .returning();
  await logAdminAction(req, 'create_zone', 'delivery_zone', created.id, { name: created.name });
  res.status(201).json({ zone: created });
});

adminRoutes.post('/banners', requireFounder, async (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown>;
  const title = String(body.title ?? '').trim();
  if (!title) {
    res.status(400).json({ error: 'Banner title required.' });
    return;
  }
  const [created] = await db
    .insert(banners)
    .values({
      title,
      subtitle: String(body.subtitle ?? '').trim(),
      ctaText: String(body.ctaText ?? 'Explore Offers').trim(),
      ctaLink: String(body.ctaLink ?? '/restaurants').trim(),
      imageUrl: String(body.imageUrl ?? '/src/assets/images/hero_taqvion_feast_1797004637114.jpg').trim(),
      placement: String(body.placement ?? 'homepage').trim(),
    })
    .returning();
  await logAdminAction(req, 'create_banner', 'banner', created.id, { title });
  res.status(201).json({ banner: created });
});

adminRoutes.delete('/banners/:id', requireFounder, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db.delete(banners).where(eq(banners.id, id));
  await logAdminAction(req, 'delete_banner', 'banner', id, {});
  res.json({ ok: true });
});

adminRoutes.post('/categories', requireFounder, async (req: AuthRequest, res) => {
  const name = String((req.body as { name?: string }).name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Category name required.' });
    return;
  }
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const [created] = await db
    .insert(foodCategories)
    .values({ name, slug, displayOrder: 10 })
    .returning();
  await logAdminAction(req, 'create_category', 'food_category', created.id, { name });
  res.status(201).json({ category: created });
});

adminRoutes.post('/cuisines', requireFounder, async (req: AuthRequest, res) => {
  const name = String((req.body as { name?: string }).name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Cuisine name required.' });
    return;
  }
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const [created] = await db
    .insert(cuisines)
    .values({ name, slug, displayOrder: 10 })
    .returning();
  await logAdminAction(req, 'create_cuisine', 'cuisine', created.id, { name });
  res.status(201).json({ cuisine: created });
});

// Global Settings & User Roles (Founder-exclusive governance)
adminRoutes.patch('/settings', requireFounder, async (req: AuthRequest, res) => {
  const updates = req.body as Record<string, string>;
  for (const [key, value] of Object.entries(updates)) {
    await db
      .insert(appSettings)
      .values({ key, value: String(value), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: String(value), updatedAt: new Date() },
      });
  }
  await logAdminAction(req, 'update_platform_settings', 'app_settings', 'global', updates);
  res.json({ ok: true });
});

adminRoutes.post('/users/:id/role', requireFounder, async (req: AuthRequest, res) => {
  const targetUserId = Number(req.params.id);
  const { role, isActive } = req.body as { role?: string; isActive?: boolean };
  const existing = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const target = existing[0];
  // Protect the verified Founder identity from accidental role stripping or suspension
  if (target.isFounderVerified && (role && role !== 'founder' && role !== 'super_admin' || isActive === false)) {
    res.status(403).json({
      error: 'Cannot demote or deactivate the verified Founder account.',
    });
    return;
  }

  const allowedRoles = [
    'customer',
    'restaurant_owner',
    'restaurant_staff',
    'delivery_partner',
    'admin',
    'super_admin',
    'founder',
  ];
  if (role && !allowedRoles.includes(role)) {
    res.status(400).json({ error: 'Invalid role value.' });
    return;
  }

  const [updated] = await db
    .update(users)
    .set({
      role: role || target.role,
      isActive: isActive !== undefined ? Boolean(isActive) : target.isActive,
      updatedAt: new Date(),
    })
    .where(eq(users.id, targetUserId))
    .returning();

  await logAdminAction(req, 'update_user_role', 'user', targetUserId, { role, isActive });
  res.json({ user: updated });
});
