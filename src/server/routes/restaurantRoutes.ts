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
  refunds,
  restaurantSubscriptions,
  restaurants,
  reviews,
  subscriptionPayments,
  subscriptionPlans,
} from '../../db/schema.ts';
import {
  isAdminPrivileged,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { canTransitionOrder } from '../orderStateMachine.ts';
import { broadcastEvent } from '../realtime.ts';

export const restaurantRoutes = Router();

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeImageRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const val = raw.trim();
  if (!val) return '';
  if (val.length > 2_000_000) return null;
  if (val.startsWith('https://') || val.startsWith('http://') || val.startsWith('/')) {
    return val;
  }
  if (SAFE_IMAGE_DATA_URL_RE.test(val)) {
    return val;
  }
  return null;
}

restaurantRoutes.use(
  requireAuth,
  requireRoles('restaurant_owner', 'restaurant_staff', 'admin', 'super_admin', 'founder'),
);

async function resolveOwnedRestaurant(req: AuthRequest, requestedId?: number) {
  const user = req.dbUser!;
  const isAdmin = isAdminPrivileged(user.role);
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
      isAdminPrivileged(req.dbUser!.role)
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
        .limit(120),
      db
        .select()
        .from(reviews)
        .where(eq(reviews.restaurantId, restaurant.id))
        .orderBy(desc(reviews.createdAt))
        .limit(50),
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
    const [items, refundRows] = await Promise.all([
      orderIds.length > 0
        ? db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : Promise.resolve([]),
      orderIds.length > 0
        ? db.select().from(refunds).where(inArray(refunds.orderId, orderIds))
        : Promise.resolve([]),
    ]);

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

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const weekStart = new Date(now.getTime() - 7 * 86400000);
    const monthStart = new Date(now.getTime() - 30 * 86400000);

    const todayOrders = orderRows.filter((o) => new Date(o.createdAt) >= todayStart);
    const todaySales = todayOrders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
      .reduce((sum, o) => sum + o.grandTotalInr, 0);

    const weeklySalesInr = completed
      .filter((o) => new Date(o.createdAt) >= weekStart)
      .reduce((sum, o) => sum + o.grandTotalInr, 0);

    const monthlySalesInr = completed
      .filter((o) => new Date(o.createdAt) >= monthStart)
      .reduce((sum, o) => sum + o.grandTotalInr, 0);

    const codRevenueInr = completed
      .filter((o) => o.paymentMethod === 'cod')
      .reduce((sum, o) => sum + o.grandTotalInr, 0);
    const onlineRevenueInr = completed
      .filter((o) => o.paymentMethod !== 'cod')
      .reduce((sum, o) => sum + o.grandTotalInr, 0);

    const refundsTotalInr = refundRows
      .filter((r) => r.status === 'refunded')
      .reduce((sum, r) => sum + r.amountInr, 0);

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
        weeklySalesInr,
        monthlySalesInr,
        totalSalesInr: totalSales,
        codRevenueInr,
        onlineRevenueInr,
        refundsTotalInr,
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

restaurantRoutes.get('/financial-report', async (req: AuthRequest, res) => {
  try {
    const requestedId = req.query.restaurantId ? Number(req.query.restaurantId) : undefined;
    const restaurant = await resolveOwnedRestaurant(req, requestedId);
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }

    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.restaurantId, restaurant.id))
      .orderBy(desc(orders.createdAt));

    const header = [
      'Order Number',
      'Date',
      'Status',
      'Payment Method',
      'Payment Status',
      'Subtotal (INR)',
      'Discount (INR)',
      'GST (INR)',
      'Delivery Fee (INR)',
      'Grand Total (INR)',
    ];
    const lines = rows.map((o) =>
      [
        o.orderNumber,
        new Date(o.createdAt).toISOString(),
        o.status,
        o.paymentMethod,
        o.paymentStatus,
        o.subtotalInr,
        o.discountInr,
        o.taxInr,
        o.deliveryFeeInr,
        o.grandTotalInr,
      ].join(','),
    );
    const csv = [header.join(','), ...lines].join('\n');

    res.json({
      restaurantName: restaurant.name,
      generatedAt: new Date().toISOString(),
      totalOrders: rows.length,
      csv,
    });
  } catch (error) {
    console.error('Financial report generation failed:', error);
    res.status(500).json({ error: 'Unable to export financial report.' });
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
    const nextLogoUrl = body.logoUrl !== undefined ? sanitizeImageRef(body.logoUrl) : restaurant.logoUrl;
    const nextCoverUrl =
      body.coverImageUrl !== undefined ? sanitizeImageRef(body.coverImageUrl) : restaurant.coverImageUrl;

    if (nextLogoUrl === null || nextCoverUrl === null) {
      res.status(400).json({ error: 'Invalid logo or cover image format. Use JPG, PNG, WebP, or an HTTPS URL.' });
      return;
    }

    let nextPhotosJson = restaurant.photosJson;
    if (Array.isArray(body.photos)) {
      const cleanedPhotos = body.photos
        .map((p) => sanitizeImageRef(p))
        .filter((p): p is string => Boolean(p))
        .slice(0, 10);
      nextPhotosJson = JSON.stringify(cleanedPhotos);
    } else if (typeof body.photosJson === 'string') {
      nextPhotosJson = body.photosJson;
    }

    const updated = await db
      .update(restaurants)
      .set({
        isOpen: body.isOpen !== undefined ? Boolean(body.isOpen) : restaurant.isOpen,
        isVegOnly: body.isVegOnly !== undefined ? Boolean(body.isVegOnly) : restaurant.isVegOnly,
        openingHours:
          typeof body.openingHours === 'string' ? body.openingHours.trim() : restaurant.openingHours,
        minOrderAmount:
          body.minOrderAmount !== undefined ? Number(body.minOrderAmount) : restaurant.minOrderAmount,
        deliveryFee: body.deliveryFee !== undefined ? Number(body.deliveryFee) : restaurant.deliveryFee,
        avgPrepMinutes:
          body.avgPrepMinutes !== undefined ? Number(body.avgPrepMinutes) : restaurant.avgPrepMinutes,
        phone: typeof body.phone === 'string' ? body.phone.trim() : restaurant.phone,
        email: typeof body.email === 'string' ? body.email.trim() : restaurant.email,
        address: typeof body.address === 'string' ? body.address.trim() : restaurant.address,
        city: typeof body.city === 'string' ? body.city.trim() : restaurant.city,
        district: typeof body.district === 'string' ? body.district.trim() : restaurant.district,
        postalCode:
          typeof body.postalCode === 'string' ? body.postalCode.trim() : restaurant.postalCode,
        lat: body.lat !== undefined && Number.isFinite(Number(body.lat)) ? Number(body.lat) : restaurant.lat,
        lng: body.lng !== undefined && Number.isFinite(Number(body.lng)) ? Number(body.lng) : restaurant.lng,
        cuisine: typeof body.cuisine === 'string' ? body.cuisine.trim() : restaurant.cuisine,
        category: typeof body.category === 'string' ? body.category.trim() : restaurant.category,
        description:
          typeof body.description === 'string' ? body.description.trim() : restaurant.description,
        logoUrl: nextLogoUrl,
        coverImageUrl: nextCoverUrl,
        photosJson: nextPhotosJson,
        fssaiNumber:
          typeof body.fssaiNumber === 'string' ? body.fssaiNumber.trim() : restaurant.fssaiNumber,
        gstNumber:
          typeof body.gstNumber === 'string' ? body.gstNumber.trim() : restaurant.gstNumber,
        bankAccountMask:
          typeof body.bankAccountMask === 'string'
            ? body.bankAccountMask.trim()
            : restaurant.bankAccountMask,
        deliveryMode:
          typeof body.deliveryMode === 'string' ? body.deliveryMode : restaurant.deliveryMode,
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

    const validatedImage =
      typeof body.imageUrl === 'string' && body.imageUrl.trim()
        ? sanitizeImageRef(body.imageUrl)
        : restaurant.coverImageUrl;
    if (validatedImage === null) {
      res.status(400).json({ error: 'Invalid dish image format. Use JPG, PNG, WebP, or an HTTPS URL.' });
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
        imageUrl: validatedImage || restaurant.coverImageUrl,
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
    const nextItemImage =
      typeof body.imageUrl === 'string' ? sanitizeImageRef(body.imageUrl) : item.imageUrl;
    if (nextItemImage === null) {
      res.status(400).json({ error: 'Invalid dish image format. Use JPG, PNG, WebP, or an HTTPS URL.' });
      return;
    }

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
        imageUrl: nextItemImage,
        prepMinutes: body.prepMinutes !== undefined ? Number(body.prepMinutes) : item.prepMinutes,
        isVeg: body.isVeg !== undefined ? Boolean(body.isVeg) : item.isVeg,
        isPopular: body.isPopular !== undefined ? Boolean(body.isPopular) : item.isPopular,
        isAvailable: body.isAvailable !== undefined ? Boolean(body.isAvailable) : item.isAvailable,
        isSoldOut: body.isSoldOut !== undefined ? Boolean(body.isSoldOut) : item.isSoldOut,
        variantsJson:
          typeof body.variantsJson === 'string'
            ? body.variantsJson
            : Array.isArray(body.variants)
              ? JSON.stringify(body.variants)
              : item.variantsJson,
        addonsJson:
          typeof body.addonsJson === 'string'
            ? body.addonsJson
            : Array.isArray(body.addons)
              ? JSON.stringify(body.addons)
              : item.addonsJson,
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

    const nextPrep = prepMinutes ? Number(prepMinutes) : order.prepMinutes;

    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({
          status: nextStatus,
          prepMinutes: nextPrep,
          estimatedMinutes: nextPrep + 15,
          cancellationReason:
            nextStatus === 'cancelled'
              ? reason?.trim() || 'Rejected by restaurant'
              : order.cancellationReason,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));

      await tx.insert(orderStatusHistory).values({
        orderId,
        fromStatus: order.status,
        toStatus: nextStatus,
        changedByUserId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        note: reason?.trim() || `Kitchen updated status to ${nextStatus} (${nextPrep}m prep)`,
      });

      await tx.insert(notifications).values({
        userId: order.customerUserId,
        targetRole: 'customer',
        title: `Order ${order.orderNumber} Update`,
        body:
          nextStatus === 'restaurant_accepted'
            ? `${restaurant.name} accepted your order (~${nextPrep} mins prep).`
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
        'role:founder',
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

restaurantRoutes.post('/reviews/:reviewId/flag', async (req: AuthRequest, res) => {
  try {
    const reviewId = Number(req.params.reviewId);
    const { reason, restaurantId } = req.body as { reason?: string; restaurantId?: number };
    const restaurant = await resolveOwnedRestaurant(req, restaurantId);
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }

    const updated = await db
      .update(reviews)
      .set({
        isFlagged: true,
        flagReason: reason?.trim() || 'Reported by restaurant owner for moderation',
      })
      .where(and(eq(reviews.id, reviewId), eq(reviews.restaurantId, restaurant.id)))
      .returning({ id: reviews.id });

    if (updated.length === 0) {
      res.status(404).json({ error: 'Review not found for your restaurant.' });
      return;
    }

    await db.insert(notifications).values({
      targetRole: 'founder',
      title: `Flagged Review (${restaurant.name})`,
      body: reason?.trim() || `Review #${reviewId} flagged for moderation.`,
      type: 'moderation',
      referenceId: String(reviewId),
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Flag review failed:', error);
    res.status(500).json({ error: 'Unable to report review.' });
  }
});
