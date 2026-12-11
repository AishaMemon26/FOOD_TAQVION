import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  deliveryPartners,
  menuItems,
  notifications,
  orderItems,
  orderStatusHistory,
  orders,
  restaurantSubscriptions,
  restaurants,
  reviews,
  subscriptionPayments,
  subscriptionPlans,
} from '../../db/schema.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { canTransitionOrder } from '../orderStateMachine.ts';
import { broadcastEvent } from '../realtime.ts';

export const restaurantRoutes = Router();

restaurantRoutes.use(
  requireAuth,
  requireRoles('restaurant_owner', 'restaurant_staff', 'admin', 'super_admin'),
);

async function resolveOwnedRestaurant(req: AuthRequest, requestedId?: number) {
  const user = req.dbUser!;
  const isAdmin = user.role === 'admin' || user.role === 'super_admin';
  if (isAdmin && requestedId) {
    const rows = await db.select().from(restaurants).where(eq(restaurants.id, requestedId)).limit(1);
    return rows[0] ?? null;
  }
  if (isAdmin) {
    const rows = await db.select().from(restaurants).orderBy(restaurants.id).limit(1);
    return rows[0] ?? null;
  }
  const rows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.ownerUserId, user.id))
    .limit(1);
  return rows[0] ?? null;
}

restaurantRoutes.get('/overview', async (req: AuthRequest, res) => {
  try {
    const requestedId = req.query.restaurantId ? Number(req.query.restaurantId) : undefined;
    const restaurant = await resolveOwnedRestaurant(req, requestedId);

    if (!restaurant) {
      res.status(404).json({
        error: 'No restaurant is linked to your account yet. Submit onboarding or ask Admin to assign one.',
      });
      return;
    }

    const [
      allRestaurantsForAdmin,
      menuList,
      orderRows,
      reviewList,
      subRows,
      subPaymentRows,
      planRows,
    ] = await Promise.all([
      req.dbUser!.role === 'super_admin' || req.dbUser!.role === 'admin'
        ? db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants)
        : Promise.resolve([]),
      db
        .select()
        .from(menuItems)
        .where(eq(menuItems.restaurantId, restaurant.id))
        .orderBy(menuItems.categoryName, menuItems.name),
      db
        .select()
        .from(orders)
        .where(eq(orders.restaurantId, restaurant.id))
        .orderBy(desc(orders.createdAt))
        .limit(80),
      db
        .select()
        .from(reviews)
        .where(eq(reviews.restaurantId, restaurant.id))
        .orderBy(desc(reviews.createdAt))
        .limit(40),
      db
        .select()
        .from(restaurantSubscriptions)
        .where(eq(restaurantSubscriptions.restaurantId, restaurant.id))
        .orderBy(desc(restaurantSubscriptions.createdAt))
        .limit(1),
      db
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.restaurantId, restaurant.id))
        .orderBy(desc(subscriptionPayments.createdAt)),
      db.select().from(subscriptionPlans).where(eq(subscriptionPlans.isActive, true)),
    ]);

    const orderIds = orderRows.map((o) => o.id);
    const items =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];

    const partnerIds = Array.from(
      new Set(orderRows.map((o) => o.deliveryPartnerId).filter((id): id is number => Boolean(id))),
    );
    const partnerRows =
      partnerIds.length > 0
        ? await db.select().from(deliveryPartners).where(inArray(deliveryPartners.id, partnerIds))
        : [];
    const partnerMap = new Map(partnerRows.map((p) => [p.id, p]));

    const enrichedOrders = orderRows.map((o) => ({
      ...o,
      items: items.filter((it) => it.orderId === o.id),
      deliveryPartner: o.deliveryPartnerId ? partnerMap.get(o.deliveryPartnerId) ?? null : null,
    }));

    const completed = orderRows.filter((o) => o.status === 'delivered');
    const totalSales = completed.reduce((sum, o) => sum + o.grandTotalInr, 0);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayOrders = orderRows.filter((o) => new Date(o.createdAt) >= todayStart);
    const todaySales = todayOrders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.grandTotalInr, 0);

    res.json({
      restaurant,
      switchableRestaurants: allRestaurantsForAdmin,
      kpis: {
        todayOrders: todayOrders.length,
        pendingOrders: orderRows.filter((o) => o.status === 'order_placed').length,
        preparingOrders: orderRows.filter((o) =>
          ['restaurant_accepted', 'preparing'].includes(o.status),
        ).length,
        readyOrders: orderRows.filter((o) => o.status === 'ready_for_pickup').length,
        completedOrders: completed.length,
        cancelledOrders: orderRows.filter((o) => o.status === 'cancelled').length,
        todaySalesInr: todaySales,
        totalSalesInr: totalSales,
        avgOrderValueInr: completed.length > 0 ? Math.round(totalSales / completed.length) : 0,
        rating: restaurant.rating,
      },
      menuItems: menuList,
      orders: enrichedOrders,
      reviews: reviewList,
      subscription: subRows[0] ?? null,
      subscriptionPayments: subPaymentRows,
      plans: planRows,
    });
  } catch (error) {
    console.error('Restaurant portal overview failed:', error);
    res.status(500).json({ error: 'Unable to load restaurant portal.' });
  }
});

restaurantRoutes.patch('/settings', async (req: AuthRequest, res) => {
  try {
    const requestedId = req.body.restaurantId ? Number(req.body.restaurantId) : undefined;
    const restaurant = await resolveOwnedRestaurant(req, requestedId);
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const updated = await db
      .update(restaurants)
      .set({
        isOpen: body.isOpen !== undefined ? Boolean(body.isOpen) : restaurant.isOpen,
        openingHours:
          typeof body.openingHours === 'string' ? body.openingHours.trim() : restaurant.openingHours,
        minOrderAmount:
          body.minOrderAmount !== undefined ? Number(body.minOrderAmount) : restaurant.minOrderAmount,
        deliveryFee: body.deliveryFee !== undefined ? Number(body.deliveryFee) : restaurant.deliveryFee,
        avgPrepMinutes:
          body.avgPrepMinutes !== undefined ? Number(body.avgPrepMinutes) : restaurant.avgPrepMinutes,
        phone: typeof body.phone === 'string' ? body.phone.trim() : restaurant.phone,
        description:
          typeof body.description === 'string' ? body.description.trim() : restaurant.description,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, restaurant.id))
      .returning();

    res.json({ restaurant: updated[0] });
  } catch (error) {
    console.error('Update restaurant settings failed:', error);
    res.status(500).json({ error: 'Unable to update restaurant settings.' });
  }
});

restaurantRoutes.post('/menu', async (req: AuthRequest, res) => {
  try {
    const requestedId = req.body.restaurantId ? Number(req.body.restaurantId) : undefined;
    const restaurant = await resolveOwnedRestaurant(req, requestedId);
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = String(body.name ?? '').trim();
    const priceInr = Number(body.priceInr ?? 0);
    if (!name || priceInr <= 0) {
      res.status(400).json({ error: 'Dish name and positive price are required.' });
      return;
    }

    const created = await db
      .insert(menuItems)
      .values({
        restaurantId: restaurant.id,
        categoryName: String(body.categoryName ?? 'Main Course').trim(),
        name,
        description: String(body.description ?? '').trim(),
        priceInr,
        discountPriceInr: body.discountPriceInr ? Number(body.discountPriceInr) : null,
        imageUrl: String(body.imageUrl ?? restaurant.coverImageUrl).trim(),
        isVeg: body.isVeg !== undefined ? Boolean(body.isVeg) : true,
        isAvailable: true,
        isSoldOut: false,
        isPopular: Boolean(body.isPopular),
        variantsJson:
          typeof body.variantsJson === 'string' ? body.variantsJson : JSON.stringify(body.variants ?? []),
        addonsJson:
          typeof body.addonsJson === 'string' ? body.addonsJson : JSON.stringify(body.addons ?? []),
        prepMinutes: Number(body.prepMinutes ?? 20),
      })
      .returning();

    res.status(201).json({ item: created[0] });
  } catch (error) {
    console.error('Add menu item failed:', error);
    res.status(500).json({ error: 'Unable to add menu item.' });
  }
});

restaurantRoutes.patch('/menu/:itemId', async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const requestedId = req.body.restaurantId ? Number(req.body.restaurantId) : undefined;
    const restaurant = await resolveOwnedRestaurant(req, requestedId);
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }

    const existing = await db
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, restaurant.id)))
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }

    const item = existing[0];
    const body = req.body as Record<string, unknown>;
    const updated = await db
      .update(menuItems)
      .set({
        name: typeof body.name === 'string' ? body.name.trim() : item.name,
        categoryName:
          typeof body.categoryName === 'string' ? body.categoryName.trim() : item.categoryName,
        description:
          typeof body.description === 'string' ? body.description.trim() : item.description,
        priceInr: body.priceInr !== undefined ? Number(body.priceInr) : item.priceInr,
        discountPriceInr:
          body.discountPriceInr !== undefined
            ? body.discountPriceInr
              ? Number(body.discountPriceInr)
              : null
            : item.discountPriceInr,
        isVeg: body.isVeg !== undefined ? Boolean(body.isVeg) : item.isVeg,
        isAvailable: body.isAvailable !== undefined ? Boolean(body.isAvailable) : item.isAvailable,
        isSoldOut: body.isSoldOut !== undefined ? Boolean(body.isSoldOut) : item.isSoldOut,
        updatedAt: new Date(),
      })
      .where(eq(menuItems.id, item.id))
      .returning();

    res.json({ item: updated[0] });
  } catch (error) {
    console.error('Update menu item failed:', error);
    res.status(500).json({ error: 'Unable to update menu item.' });
  }
});

restaurantRoutes.delete('/menu/:itemId', async (req: AuthRequest, res) => {
  const itemId = Number(req.params.itemId);
  const requestedId = req.query.restaurantId ? Number(req.query.restaurantId) : undefined;
  const restaurant = await resolveOwnedRestaurant(req, requestedId);
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found.' });
    return;
  }
  await db
    .delete(menuItems)
    .where(and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, restaurant.id)));
  res.json({ ok: true });
});

restaurantRoutes.post('/orders/:orderId/transition', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const { nextStatus, prepMinutes, reason, restaurantId } = req.body as {
      nextStatus?: string;
      prepMinutes?: number;
      reason?: string;
      restaurantId?: number;
    };

    const restaurant = await resolveOwnedRestaurant(req, restaurantId);
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }

    const found = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.restaurantId, restaurant.id)))
      .limit(1);
    if (found.length === 0) {
      res.status(404).json({ error: 'Order not found for your restaurant.' });
      return;
    }

    const order = found[0];
    const allowedTargets = ['restaurant_accepted', 'preparing', 'ready_for_pickup', 'cancelled'];
    if (!nextStatus || !allowedTargets.includes(nextStatus) || !canTransitionOrder(order.status, nextStatus)) {
      res.status(400).json({ error: `Cannot transition order from ${order.status} to ${nextStatus}.` });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({
          status: nextStatus,
          prepMinutes: prepMinutes ? Number(prepMinutes) : order.prepMinutes,
          cancellationReason: nextStatus === 'cancelled' ? reason?.trim() || 'Rejected by restaurant' : order.cancellationReason,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));

      await tx.insert(orderStatusHistory).values({
        orderId,
        fromStatus: order.status,
        toStatus: nextStatus,
        changedByUserId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        note: reason?.trim() || `Kitchen updated status to ${nextStatus}`,
      });

      await tx.insert(notifications).values({
        userId: order.customerUserId,
        targetRole: 'customer',
        title: `Order ${order.orderNumber} Update`,
        body:
          nextStatus === 'restaurant_accepted'
            ? `${restaurant.name} accepted your order.`
            : nextStatus === 'preparing'
              ? `${restaurant.name} is preparing your food.`
              : nextStatus === 'ready_for_pickup'
                ? `Your order from ${restaurant.name} is ready for pickup.`
                : `Order ${order.orderNumber} was cancelled by the restaurant.`,
        type: 'order',
        referenceId: String(orderId),
      });

      if (nextStatus === 'ready_for_pickup') {
        await tx.insert(notifications).values({
          targetRole: 'delivery_partner',
          title: `Pickup Ready: ${order.orderNumber}`,
          body: `${restaurant.name} has an order ready for delivery (${order.deliveryAddressText}).`,
          type: 'delivery',
          referenceId: String(orderId),
        });
      }
    });

    broadcastEvent(
      [
        `order:${orderId}`,
        `user:${order.customerUserId}`,
        `restaurant:${restaurant.id}`,
        'delivery:pool',
        'role:delivery_partner',
        'role:super_admin',
      ],
      'order:updated',
      { orderId, status: nextStatus },
    );

    res.json({ ok: true, status: nextStatus });
  } catch (error) {
    console.error('Order transition failed:', error);
    res.status(500).json({ error: 'Unable to update order status.' });
  }
});

restaurantRoutes.post('/reviews/:reviewId/reply', async (req: AuthRequest, res) => {
  try {
    const reviewId = Number(req.params.reviewId);
    const { reply, restaurantId } = req.body as { reply?: string; restaurantId?: number };
    const restaurant = await resolveOwnedRestaurant(req, restaurantId);
    if (!restaurant || !reply?.trim()) {
      res.status(400).json({ error: 'Valid reply and restaurant ownership required.' });
      return;
    }

    await db
      .update(reviews)
      .set({ restaurantReply: reply.trim() })
      .where(and(eq(reviews.id, reviewId), eq(reviews.restaurantId, restaurant.id)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Review reply failed:', error);
    res.status(500).json({ error: 'Unable to save reply.' });
  }
});
