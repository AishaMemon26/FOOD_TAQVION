import { Router } from 'express';
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  deliveryEarnings,
  deliveryLocations,
  deliveryPartners,
  notifications,
  orderStatusHistory,
  orders,
  payments,
  restaurants,
  users,
} from '../../db/schema.ts';
import {
  isAdminPrivileged,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { canTransitionOrder } from '../orderStateMachine.ts';
import { broadcastEvent } from '../realtime.ts';

export const deliveryRoutes = Router();

deliveryRoutes.use(
  requireAuth,
  requireRoles('delivery_partner', 'admin', 'super_admin', 'founder'),
);

async function resolveDeliveryPartner(req: AuthRequest, partnerIdParam?: number) {
  const user = req.dbUser!;
  const isAdmin = isAdminPrivileged(user.role);
  if (isAdmin && partnerIdParam) {
    const rows = await db
      .select()
      .from(deliveryPartners)
      .where(eq(deliveryPartners.id, partnerIdParam))
      .limit(1);
    return rows[0] ?? null;
  }
  const own = await db
    .select()
    .from(deliveryPartners)
    .where(eq(deliveryPartners.userId, user.id))
    .limit(1);
  if (own.length > 0) return own[0];
  if (isAdmin) {
    const first = await db
      .select()
      .from(deliveryPartners)
      .where(eq(deliveryPartners.isApproved, true))
      .limit(1);
    return first[0] ?? null;
  }
  return null;
}

function parseRejectedOrderIds(jsonStr: string | null | undefined): number[] {
  try {
    const parsed = JSON.parse(jsonStr || '[]');
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
  } catch {
    return [];
  }
}

deliveryRoutes.get('/overview', async (req: AuthRequest, res) => {
  try {
    const partnerId = req.query.partnerId ? Number(req.query.partnerId) : undefined;
    const partner = await resolveDeliveryPartner(req, partnerId);

    if (!partner) {
      res.status(404).json({
        error: 'No approved delivery partner profile linked to your account yet.',
      });
      return;
    }

    const canSeePool = partner.isApproved && partner.isOnline;
    const rejectedIds = new Set(parseRejectedOrderIds(partner.rejectedOrderIdsJson));

    const [availableOrders, assignedOrders, earningsRows, allPartnersForAdmin] = await Promise.all([
      canSeePool
        ? db
            .select({
              order: orders,
              restaurantName: restaurants.name,
              restaurantAddress: restaurants.address,
              restaurantLat: restaurants.lat,
              restaurantLng: restaurants.lng,
              restaurantPhone: restaurants.phone,
            })
            .from(orders)
            .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
            .where(
              and(
                inArray(orders.status, ['restaurant_accepted', 'preparing', 'ready_for_pickup']),
                isNull(orders.deliveryPartnerId),
              ),
            )
            .orderBy(desc(orders.createdAt))
            .limit(20)
        : Promise.resolve([]),
      db
        .select({
          order: orders,
          restaurantName: restaurants.name,
          restaurantAddress: restaurants.address,
          restaurantLat: restaurants.lat,
          restaurantLng: restaurants.lng,
          restaurantPhone: restaurants.phone,
        })
        .from(orders)
        .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
        .where(eq(orders.deliveryPartnerId, partner.id))
        .orderBy(desc(orders.createdAt))
        .limit(40),
      db
        .select()
        .from(deliveryEarnings)
        .where(eq(deliveryEarnings.deliveryPartnerId, partner.id))
        .orderBy(desc(deliveryEarnings.createdAt)),
      isAdminPrivileged(req.dbUser!.role)
        ? db.select({ id: deliveryPartners.id, fullName: deliveryPartners.fullName }).from(deliveryPartners)
        : Promise.resolve([]),
    ]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEarningsInr = earningsRows
      .filter((e) => new Date(e.createdAt) >= todayStart)
      .reduce((sum, e) => sum + e.totalInr, 0);
    const totalEarningsInr = earningsRows.reduce((sum, e) => sum + e.totalInr, 0);

    const activeOrders = assignedOrders
      .filter((r) => !['delivered', 'cancelled', 'refunded'].includes(r.order.status))
      .map((r) => ({
        ...r.order,
        restaurantName: r.restaurantName,
        restaurantAddress: r.restaurantAddress,
        restaurantLat: r.restaurantLat,
        restaurantLng: r.restaurantLng,
        restaurantPhone: r.restaurantPhone,
      }));

    const historyOrders = assignedOrders
      .filter((r) => ['delivered', 'cancelled', 'refunded'].includes(r.order.status))
      .map((r) => ({
        ...r.order,
        restaurantName: r.restaurantName,
        restaurantAddress: r.restaurantAddress,
      }));

    res.json({
      partner,
      switchablePartners: allPartnersForAdmin,
      availableOrders: availableOrders
        .filter((r) => !rejectedIds.has(r.order.id))
        .map((r) => ({
          ...r.order,
          restaurantName: r.restaurantName,
          restaurantAddress: r.restaurantAddress,
          restaurantLat: r.restaurantLat,
          restaurantLng: r.restaurantLng,
          restaurantPhone: r.restaurantPhone,
        })),
      activeOrders,
      historyOrders,
      earnings: earningsRows,
      kpis: {
        todayEarningsInr,
        totalEarningsInr,
        completedCount: historyOrders.filter((o) => o.status === 'delivered').length,
        activeCount: activeOrders.length,
      },
    });
  } catch (error) {
    console.error('Delivery overview failed:', error);
    res.status(500).json({ error: 'Unable to load delivery dashboard.' });
  }
});

deliveryRoutes.post('/toggle-online', async (req: AuthRequest, res) => {
  try {
    const partnerId = req.body.partnerId ? Number(req.body.partnerId) : undefined;
    const partner = await resolveDeliveryPartner(req, partnerId);
    if (!partner) {
      res.status(404).json({ error: 'Partner not found.' });
      return;
    }
    if (!partner.isApproved) {
      res.status(403).json({ error: 'Your delivery partner profile must be approved before going online.' });
      return;
    }
    const nextState = req.body.isOnline !== undefined ? Boolean(req.body.isOnline) : !partner.isOnline;
    const updated = await db
      .update(deliveryPartners)
      .set({ isOnline: nextState, updatedAt: new Date() })
      .where(eq(deliveryPartners.id, partner.id))
      .returning();

    res.json({ partner: updated[0] });
  } catch (error) {
    console.error('Toggle online failed:', error);
    res.status(500).json({ error: 'Could not update availability.' });
  }
});

// Atomic order claim preventing duplicate delivery partner assignment
deliveryRoutes.post('/orders/:orderId/claim', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const partnerId = req.body.partnerId ? Number(req.body.partnerId) : undefined;
    const partner = await resolveDeliveryPartner(req, partnerId);
    if (!partner || !partner.isApproved) {
      res.status(403).json({ error: 'Approved delivery partner profile required.' });
      return;
    }
    if (!partner.isOnline && !isAdminPrivileged(req.dbUser!.role)) {
      res.status(403).json({ error: 'Go online first to accept delivery requests.' });
      return;
    }

    const claimed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(orders)
        .set({
          deliveryPartnerId: partner.id,
          status: 'delivery_partner_assigned',
          assignmentExpiresAt: new Date(Date.now() + 10 * 60000),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(orders.id, orderId),
            isNull(orders.deliveryPartnerId),
            inArray(orders.status, ['restaurant_accepted', 'preparing', 'ready_for_pickup']),
          ),
        )
        .returning();

      if (updated.length === 0) {
        return null;
      }

      const ord = updated[0];
      await tx.insert(orderStatusHistory).values({
        orderId,
        fromStatus: 'ready_for_pickup',
        toStatus: 'delivery_partner_assigned',
        changedByUserId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        note: `Assigned to ${partner.fullName} (${partner.vehicleNumber})`,
      });

      await tx.insert(notifications).values({
        userId: ord.customerUserId,
        targetRole: 'customer',
        title: `Delivery Partner Assigned`,
        body: `${partner.fullName} (${partner.vehicleNumber}) is heading to pick up order ${ord.orderNumber}.`,
        type: 'delivery',
        referenceId: String(orderId),
      });

      return ord;
    });

    if (!claimed) {
      res.status(409).json({
        error: 'This order was already claimed by another partner or is no longer eligible.',
      });
      return;
    }

    broadcastEvent(
      [
        `order:${orderId}`,
        `user:${claimed.customerUserId}`,
        `restaurant:${claimed.restaurantId}`,
        'delivery:pool',
        'role:founder',
        'role:super_admin',
      ],
      'partner:assigned',
      { orderId, partnerId: partner.id, partnerName: partner.fullName },
    );

    res.json({ order: claimed });
  } catch (error) {
    console.error('Claim order failed:', error);
    res.status(500).json({ error: 'Unable to claim delivery.' });
  }
});

// Reject or release delivery request back into pool
deliveryRoutes.post('/orders/:orderId/reject', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const { partnerId, reason } = req.body as { partnerId?: number; reason?: string };
    const partner = await resolveDeliveryPartner(req, partnerId);
    if (!partner) {
      res.status(404).json({ error: 'Partner profile not found.' });
      return;
    }

    const rejected = Array.from(new Set([...parseRejectedOrderIds(partner.rejectedOrderIdsJson), orderId])).slice(-50);

    await db.transaction(async (tx) => {
      await tx
        .update(deliveryPartners)
        .set({
          rejectedOrderIdsJson: JSON.stringify(rejected),
          updatedAt: new Date(),
        })
        .where(eq(deliveryPartners.id, partner.id));

      const assigned = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.deliveryPartnerId, partner.id)))
        .limit(1);

      if (assigned.length > 0 && assigned[0].status === 'delivery_partner_assigned') {
        await tx
          .update(orders)
          .set({
            deliveryPartnerId: null,
            status: 'ready_for_pickup',
            assignmentExpiresAt: null,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, orderId));

        await tx.insert(orderStatusHistory).values({
          orderId,
          fromStatus: 'delivery_partner_assigned',
          toStatus: 'ready_for_pickup',
          changedByUserId: req.dbUser!.id,
          actorRole: req.dbUser!.role,
          note: reason?.trim() || `${partner.fullName} rejected request; returned to delivery pool`,
        });
      }
    });

    broadcastEvent(['delivery:pool', 'role:delivery_partner', 'role:founder', 'role:super_admin'], 'order:updated', {
      orderId,
      reopened: true,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Reject delivery order failed:', error);
    res.status(500).json({ error: 'Unable to reject delivery request.' });
  }
});

deliveryRoutes.post('/orders/:orderId/status', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const { nextStatus, otp, partnerId } = req.body as {
      nextStatus?: string;
      otp?: string;
      partnerId?: number;
    };

    const partner = await resolveDeliveryPartner(req, partnerId);
    if (!partner) {
      res.status(404).json({ error: 'Partner profile not found.' });
      return;
    }

    const found = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.deliveryPartnerId, partner.id)))
      .limit(1);

    if (found.length === 0) {
      res.status(404).json({ error: 'Assigned order not found.' });
      return;
    }

    const order = found[0];
    if (!nextStatus || !['picked_up', 'on_the_way', 'delivered'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid delivery status action.' });
      return;
    }
    if (!canTransitionOrder(order.status, nextStatus)) {
      res.status(400).json({ error: `Cannot move from ${order.status} to ${nextStatus}.` });
      return;
    }

    if (nextStatus === 'delivered') {
      if (!otp || otp.trim() !== order.deliveryOtp) {
        res.status(400).json({ error: 'Invalid 4-digit customer delivery OTP.' });
        return;
      }
    }

    await db.transaction(async (tx) => {
      const isCodCompleted = nextStatus === 'delivered' && order.paymentMethod === 'cod';
      const updatedRows = await tx
        .update(orders)
        .set({
          status: nextStatus,
          paymentStatus: isCodCompleted ? 'cod_collected' : order.paymentStatus,
          deliveredAt: nextStatus === 'delivered' ? new Date() : order.deliveredAt,
          updatedAt: new Date(),
        })
        .where(
          nextStatus === 'delivered'
            ? and(eq(orders.id, orderId), ne(orders.status, 'delivered'))
            : eq(orders.id, orderId),
        )
        .returning({ id: orders.id });

      if (nextStatus === 'delivered' && updatedRows.length === 0) {
        return;
      }

      await tx.insert(orderStatusHistory).values({
        orderId,
        fromStatus: order.status,
        toStatus: nextStatus,
        changedByUserId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        note:
          nextStatus === 'delivered'
            ? isCodCompleted
              ? `Delivered with OTP verified. COD ₹${order.grandTotalInr} collected.`
              : 'Delivered with customer OTP verified.'
            : `Delivery status updated to ${nextStatus}`,
      });

      if (nextStatus === 'delivered') {
        if (isCodCompleted) {
          await tx
            .update(payments)
            .set({
              status: 'cod_collected',
              codCollectedByPartnerId: partner.id,
              updatedAt: new Date(),
            })
            .where(eq(payments.orderId, orderId));
        }

        if (order.coinsEarned > 0) {
          await tx
            .update(users)
            .set({
              loyaltyCoins: sql`${users.loyaltyCoins} + ${order.coinsEarned}`,
              updatedAt: new Date(),
            })
            .where(eq(users.id, order.customerUserId));
        }

        await tx
          .update(deliveryPartners)
          .set({
            totalDeliveries: sql`${deliveryPartners.totalDeliveries} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(deliveryPartners.id, partner.id));

        await tx.insert(deliveryEarnings).values({
          deliveryPartnerId: partner.id,
          orderId,
          basePayInr: 30,
          distanceBonusInr: 12,
          incentiveInr: 8,
          totalInr: 50,
          payoutStatus: 'pending',
        });
      }

      await tx.insert(notifications).values({
        userId: order.customerUserId,
        targetRole: 'customer',
        title: `Order ${order.orderNumber} ${
          nextStatus === 'picked_up'
            ? 'Picked Up'
            : nextStatus === 'on_the_way'
              ? 'On the Way'
              : 'Delivered'
        }`,
        body:
          nextStatus === 'delivered'
            ? `Your TAQVION FOOD order has been delivered.${
                order.coinsEarned > 0 ? ` +${order.coinsEarned} TAQVION Coins credited!` : ' Enjoy your meal!'
              }`
            : `${partner.fullName} is ${nextStatus.replaceAll('_', ' ')} with your order.`,
        type: 'delivery',
        referenceId: String(orderId),
      });
    });

    broadcastEvent(
      [
        `order:${orderId}`,
        `user:${order.customerUserId}`,
        `restaurant:${order.restaurantId}`,
        'role:founder',
        'role:super_admin',
      ],
      'order:updated',
      { orderId, status: nextStatus, gpsTrackingStopped: nextStatus === 'delivered' },
    );

    res.json({ ok: true, status: nextStatus });
  } catch (error) {
    console.error('Delivery status update failed:', error);
    res.status(500).json({ error: 'Unable to update delivery status.' });
  }
});

// Active-delivery-only GPS tracking
deliveryRoutes.post('/location', async (req: AuthRequest, res) => {
  try {
    const { orderId, lat, lng, heading, speedKmh, partnerId } = req.body as {
      orderId?: number;
      lat?: number;
      lng?: number;
      heading?: number;
      speedKmh?: number;
      partnerId?: number;
    };

    const partner = await resolveDeliveryPartner(req, partnerId);
    if (!partner || !partner.isApproved) {
      res.status(403).json({ error: 'Approved delivery partner profile required.' });
      return;
    }
    if (!partner.isOnline) {
      res.status(400).json({ error: 'Location sharing is disabled while partner is offline.' });
      return;
    }

    const cleanLat = Number(lat);
    const cleanLng = Number(lng);
    if (!Number.isFinite(cleanLat) || !Number.isFinite(cleanLng)) {
      res.status(400).json({ error: 'Valid GPS coordinates are required.' });
      return;
    }

    if (!orderId) {
      res.status(400).json({
        error: 'Live GPS tracking is only active while fulfilling an assigned order.',
      });
      return;
    }

    const ordRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, Number(orderId)), eq(orders.deliveryPartnerId, partner.id)))
      .limit(1);

    if (
      ordRows.length === 0 ||
      ['delivered', 'cancelled', 'refunded'].includes(ordRows[0].status)
    ) {
      res.status(400).json({
        error: 'GPS tracking automatically stops once the order is delivered or cancelled.',
      });
      return;
    }

    await db
      .update(deliveryPartners)
      .set({
        currentLat: cleanLat,
        currentLng: cleanLng,
        lastLocationAt: new Date(),
      })
      .where(eq(deliveryPartners.id, partner.id));

    await db.insert(deliveryLocations).values({
      orderId: Number(orderId),
      deliveryPartnerId: partner.id,
      lat: cleanLat,
      lng: cleanLng,
      heading: Number(heading ?? 0),
      speedKmh: Number(speedKmh ?? 24),
    });

    broadcastEvent(
      [`order:${orderId}`, `user:${ordRows[0].customerUserId}`, 'role:founder', 'role:super_admin'],
      'delivery:location',
      {
        orderId: Number(orderId),
        lat: cleanLat,
        lng: cleanLng,
        partnerName: partner.fullName,
      },
    );

    res.json({ ok: true, trackingActive: true });
  } catch (error) {
    console.error('GPS update error:', error);
    res.status(500).json({ error: 'Could not update location.' });
  }
});
