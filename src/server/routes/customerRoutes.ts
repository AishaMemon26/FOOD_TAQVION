import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  appSettings,
  coupons,
  customerAddresses,
  deliveryLocations,
  deliveryPartners,
  favorites,
  menuItems,
  notifications,
  orderItems,
  orderStatusHistory,
  orders,
  payments,
  paymentWebhookEvents,
  refunds,
  restaurantSubscriptions,
  restaurants,
  reviews,
  supportTickets,
  users,
} from '../../db/schema.ts';
import { isAdminPrivileged, requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import {
  canTransitionOrder,
  generateDeliveryOtp,
  generateOrderNumber,
} from '../orderStateMachine.ts';
import {
  buildUpiPaymentUri,
  calculateCoinsEarned,
  calculateLoyaltyRedemption,
  safeTimingEqualHex,
  signInstantPayToken,
  verifyInstantPayToken,
} from '../instantPay.ts';
import { broadcastEvent } from '../realtime.ts';

export const customerRoutes = Router();

customerRoutes.use(requireAuth);

customerRoutes.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const roleTargets =
      user.role === 'founder'
        ? ['founder', 'super_admin']
        : [user.role];

    const [addresses, favs, unreadNotifications] = await Promise.all([
      db.select().from(customerAddresses).where(eq(customerAddresses.userId, user.id)),
      db.select().from(favorites).where(eq(favorites.userId, user.id)),
      db
        .select()
        .from(notifications)
        .where(
          or(
            eq(notifications.userId, user.id),
            and(isNull(notifications.userId), inArray(notifications.targetRole, roleTargets)),
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(25),
    ]);

    res.json({
      user,
      addresses,
      favoriteRestaurantIds: favs.map((f) => f.restaurantId),
      notifications: unreadNotifications,
    });
  } catch (error) {
    console.error('Auth me failed:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

customerRoutes.patch('/auth/profile', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { fullName, phone } = req.body as { fullName?: string; phone?: string };
    const updated = await db
      .update(users)
      .set({
        fullName: fullName?.trim() || user.fullName,
        phone: phone?.trim() ?? user.phone,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

customerRoutes.get('/addresses', async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(customerAddresses)
    .where(eq(customerAddresses.userId, req.dbUser!.id))
    .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.createdAt));
  res.json({ addresses: rows });
});

customerRoutes.post('/addresses', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const body = req.body as Record<string, unknown>;
    const addressLine = String(body.addressLine ?? '').trim();
    if (!addressLine) {
      res.status(400).json({ error: 'Address line is required.' });
      return;
    }

    const isDefault = Boolean(body.isDefault);
    if (isDefault) {
      await db
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(eq(customerAddresses.userId, userId));
    }

    const inserted = await db
      .insert(customerAddresses)
      .values({
        userId,
        label: String(body.label ?? 'Home').trim(),
        addressLine,
        landmark: String(body.landmark ?? '').trim(),
        city: String(body.city ?? 'Himatnagar').trim(),
        district: String(body.district ?? 'Sabarkantha').trim(),
        postalCode: String(body.postalCode ?? '383001').trim(),
        lat: Number(body.lat ?? 23.5969),
        lng: Number(body.lng ?? 72.963),
        isDefault,
      })
      .returning();

    res.status(201).json({ address: inserted[0] });
  } catch (error) {
    console.error('Address save failed:', error);
    res.status(500).json({ error: 'Could not save address.' });
  }
});

customerRoutes.delete('/addresses/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db
    .delete(customerAddresses)
    .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userId, req.dbUser!.id)));
  res.json({ ok: true });
});

customerRoutes.post('/favorites/toggle', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const restaurantId = Number((req.body as { restaurantId?: number }).restaurantId);
    if (!restaurantId) {
      res.status(400).json({ error: 'restaurantId is required.' });
      return;
    }
    const existing = await db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.restaurantId, restaurantId)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(favorites).where(eq(favorites.id, existing[0].id));
      res.json({ favorited: false });
      return;
    }

    await db.insert(favorites).values({ userId, restaurantId });
    res.json({ favorited: true });
  } catch (error) {
    console.error('Favorite toggle failed:', error);
    res.status(500).json({ error: 'Unable to update favorites.' });
  }
});

// Recently ordered dishes for Customer Homepage
customerRoutes.get('/orders/recent-items', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const recentOrders = await db
      .select({
        orderId: orders.id,
        restaurantId: orders.restaurantId,
        restaurantName: restaurants.name,
        restaurantSlug: restaurants.slug,
      })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(eq(orders.customerUserId, userId))
      .orderBy(desc(orders.createdAt))
      .limit(8);

    if (recentOrders.length === 0) {
      res.json({ recentItems: [] });
      return;
    }

    const orderIds = recentOrders.map((o) => o.orderId);
    const items = await db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, orderIds));

    const menuIds = Array.from(
      new Set(items.map((i) => i.menuItemId).filter((id): id is number => Boolean(id))),
    );
    const menuRows =
      menuIds.length > 0
        ? await db.select().from(menuItems).where(inArray(menuItems.id, menuIds))
        : [];
    const menuMap = new Map(menuRows.map((m) => [m.id, m]));
    const orderRestMap = new Map(recentOrders.map((o) => [o.orderId, o]));

    const seenKeys = new Set<string>();
    const recentItems: Array<{
      menuItemId: number | null;
      itemName: string;
      unitPriceInr: number;
      restaurantId: number;
      restaurantName: string;
      restaurantSlug: string;
      imageUrl: string;
      isVeg: boolean;
    }> = [];

    for (const item of items) {
      const rest = orderRestMap.get(item.orderId);
      if (!rest) continue;
      const key = `${rest.restaurantId}:${item.itemName}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const m = item.menuItemId ? menuMap.get(item.menuItemId) : undefined;
      recentItems.push({
        menuItemId: item.menuItemId,
        itemName: item.itemName,
        unitPriceInr: item.unitPriceInr,
        restaurantId: rest.restaurantId,
        restaurantName: rest.restaurantName,
        restaurantSlug: rest.restaurantSlug,
        imageUrl: m?.imageUrl || '',
        isVeg: m?.isVeg ?? true,
      });
      if (recentItems.length >= 6) break;
    }

    res.json({ recentItems });
  } catch (error) {
    console.error('Recent items fetch failed:', error);
    res.status(500).json({ error: 'Unable to fetch recently ordered items.' });
  }
});

// Create Order (Idempotent per customer, server-side price & tax computation, active subscription check)
customerRoutes.post('/orders', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const body = req.body as {
      restaurantId?: number;
      items?: Array<{
        menuItemId: number;
        quantity: number;
        variantName?: string;
        addons?: string[];
        specialNotes?: string;
      }>;
      paymentMethod?: string;
      couponCode?: string;
      redeemCoins?: boolean;
      scheduledFor?: string;
      deliveryAddressText?: string;
      deliveryLat?: number;
      deliveryLng?: number;
      contactPhone?: string;
      specialInstructions?: string;
      idempotencyKey?: string;
    };

    const restaurantId = Number(body.restaurantId);
    const itemsInput = Array.isArray(body.items) ? body.items : [];
    const paymentMethod = String(body.paymentMethod ?? 'cod').toLowerCase();
    const scheduledFor = String(body.scheduledFor ?? 'ASAP').trim().slice(0, 64) || 'ASAP';
    const wantsRedeemCoins = Boolean(body.redeemCoins);
    const deliveryAddressText = String(body.deliveryAddressText ?? '').trim();
    const contactPhone = String(body.contactPhone ?? user.phone ?? '').trim();
    const idempotencyKey =
      String(body.idempotencyKey ?? '').trim() ||
      `ord_${user.id}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    if (!restaurantId || itemsInput.length === 0 || !deliveryAddressText || !contactPhone) {
      res.status(400).json({
        error: 'Restaurant, at least one item, delivery address, and contact phone are required.',
      });
      return;
    }

    if (!['cod', 'upi', 'card', 'netbanking', 'razorpay'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Unsupported payment method.' });
      return;
    }

    // Customer-scoped duplicate order idempotency check
    const dupOrder = await db
      .select()
      .from(orders)
      .where(and(eq(orders.idempotencyKey, idempotencyKey), eq(orders.customerUserId, user.id)))
      .limit(1);
    if (dupOrder.length > 0) {
      res.status(200).json({ order: dupOrder[0], deduplicated: true });
      return;
    }

    const restRows = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);
    if (restRows.length === 0 || !restRows[0].isApproved || !restRows[0].isOpen || restRows[0].status !== 'approved') {
      res.status(400).json({ error: 'Restaurant is currently unavailable for ordering.' });
      return;
    }
    const restaurant = restRows[0];

    // Verify subscription is not expired (grace period permits ordering, expired blocks new orders while keeping history)
    const subRows = await db
      .select()
      .from(restaurantSubscriptions)
      .where(eq(restaurantSubscriptions.restaurantId, restaurant.id))
      .orderBy(desc(restaurantSubscriptions.createdAt))
      .limit(1);
    if (subRows.length > 0) {
      const sub = subRows[0];
      if (
        sub.status === 'expired' ||
        sub.status === 'cancelled' ||
        new Date() > new Date(sub.graceEndDate)
      ) {
        res.status(400).json({
          error: `${restaurant.name}'s platform subscription has expired and new orders are temporarily paused.`,
        });
        return;
      }
    }

    const menuIds = itemsInput.map((i) => Number(i.menuItemId));
    const dbMenuItems = await db
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.restaurantId, restaurantId), inArray(menuItems.id, menuIds)));

    const menuMap = new Map(dbMenuItems.map((m) => [m.id, m]));

    let subtotalInr = 0;
    const computedLines: Array<{
      menuItemId: number;
      itemName: string;
      unitPriceInr: number;
      quantity: number;
      variantName: string;
      addonsText: string;
      specialNotes: string;
      lineTotalInr: number;
    }> = [];

    for (const line of itemsInput) {
      const qty = Math.max(1, Math.min(25, Math.floor(Number(line.quantity || 1))));
      const dbItem = menuMap.get(Number(line.menuItemId));
      if (!dbItem || !dbItem.isAvailable || dbItem.isSoldOut) {
        res.status(400).json({
          error: `${dbItem?.name ?? 'An item'} is currently sold out or unavailable.`,
        });
        return;
      }

      const basePrice = dbItem.discountPriceInr ?? dbItem.priceInr;
      let variantDelta = 0;
      const variantName = String(line.variantName ?? '').trim();
      try {
        const variants = JSON.parse(dbItem.variantsJson || '[]') as Array<{
          name: string;
          deltaInr: number;
        }>;
        const foundVariant = variants.find((v) => v.name === variantName);
        if (foundVariant) variantDelta = Number(foundVariant.deltaInr || 0);
      } catch {
        // fallback 0
      }

      let addonTotal = 0;
      const selectedAddonNames = Array.isArray(line.addons) ? line.addons : [];
      try {
        const addons = JSON.parse(dbItem.addonsJson || '[]') as Array<{
          name: string;
          priceInr: number;
        }>;
        for (const aName of selectedAddonNames) {
          const foundAddon = addons.find((a) => a.name === aName);
          if (foundAddon) addonTotal += Number(foundAddon.priceInr || 0);
        }
      } catch {
        // fallback 0
      }

      const unitPriceInr = basePrice + variantDelta + addonTotal;
      const lineTotalInr = unitPriceInr * qty;
      subtotalInr += lineTotalInr;

      computedLines.push({
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        unitPriceInr,
        quantity: qty,
        variantName,
        addonsText: selectedAddonNames.join(', '),
        specialNotes: String(line.specialNotes ?? '').trim(),
        lineTotalInr,
      });
    }

    if (subtotalInr < restaurant.minOrderAmount) {
      res.status(400).json({
        error: `Minimum order for ${restaurant.name} is ₹${restaurant.minOrderAmount}.`,
      });
      return;
    }

    let discountInr = 0;
    const cleanCoupon = String(body.couponCode ?? '').trim().toUpperCase();
    if (cleanCoupon) {
      const couponRows = await db
        .select()
        .from(coupons)
        .where(and(eq(coupons.code, cleanCoupon), eq(coupons.isActive, true)))
        .limit(1);
      if (couponRows.length > 0) {
        const c = couponRows[0];
        const notExpired = !c.validUntil || new Date(c.validUntil) >= new Date();
        if (notExpired && subtotalInr >= c.minOrderInr) {
          const raw =
            c.discountType === 'percent'
              ? Math.round((subtotalInr * c.discountValue) / 100)
              : c.discountValue;
          discountInr = Math.min(raw, c.maxDiscountInr);
        }
      }
    }

    const allSettingsRows = await db.select().from(appSettings);
    const settingsMap = Object.fromEntries(allSettingsRows.map((s) => [s.key, s.value]));
    const gstPercent = Number(settingsMap['gst_percent'] ?? 5);
    const cashbackPercent = Number(settingsMap['cashback_percent'] ?? 5);
    const maxCoinRedeemPercent = Number(settingsMap['max_coin_redeem_percent'] ?? 20);
    const merchantUpiId = settingsMap['merchant_upi_id'] || 'taqvionfood@upi';

    const deliveryFeeInr = restaurant.deliveryFee;
    const isCod = paymentMethod === 'cod';
    const otp = generateDeliveryOtp();
    const orderNumber = generateOrderNumber();

    const rzpKeyId = process.env['RAZORPAY_KEY_ID'];
    const rzpSecret = process.env['RAZORPAY_KEY_SECRET'];
    const isLiveRazorpay = Boolean(!isCod && rzpKeyId && rzpSecret);

    const createdResult = await db.transaction(async (tx) => {
      const freshUsers = await tx
        .select({ loyaltyCoins: users.loyaltyCoins })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);
      const availableCoins = freshUsers[0]?.loyaltyCoins ?? 0;

      const subtotalAfterCoupon = Math.max(0, subtotalInr - discountInr);
      const { coinsRedeemedInr } = calculateLoyaltyRedemption(
        subtotalAfterCoupon,
        availableCoins,
        maxCoinRedeemPercent,
        wantsRedeemCoins,
      );

      if (coinsRedeemedInr > 0) {
        const deducted = await tx
          .update(users)
          .set({
            loyaltyCoins: sql`${users.loyaltyCoins} - ${coinsRedeemedInr}`,
            updatedAt: new Date(),
          })
          .where(and(eq(users.id, user.id), gte(users.loyaltyCoins, coinsRedeemedInr)))
          .returning({ id: users.id });
        if (deducted.length === 0) {
          throw new Error('INSUFFICIENT_COINS');
        }
      }

      const netFoodSubtotal = Math.max(0, subtotalAfterCoupon - coinsRedeemedInr);
      const taxInr = Math.round((netFoodSubtotal * gstPercent) / 100);
      const grandTotalInr = Math.max(1, netFoodSubtotal + deliveryFeeInr + taxInr);
      const coinsEarned = calculateCoinsEarned(netFoodSubtotal, cashbackPercent);

      let razorpayOrderId = '';
      if (isLiveRazorpay) {
        const authToken = Buffer.from(`${rzpKeyId}:${rzpSecret}`).toString('base64');
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: grandTotalInr * 100,
            currency: 'INR',
            receipt: orderNumber,
          }),
        });
        if (rzpRes.ok) {
          const rzpData = (await rzpRes.json()) as { id?: string };
          razorpayOrderId = rzpData.id ?? '';
        } else {
          throw new Error('RAZORPAY_ORDER_FAILED');
        }
      } else if (!isCod) {
        razorpayOrderId = `taq_upi_${crypto.randomBytes(6).toString('hex')}`;
      }

      const [newOrder] = await tx
        .insert(orders)
        .values({
          orderNumber,
          idempotencyKey,
          customerUserId: user.id,
          restaurantId: restaurant.id,
          status: 'order_placed',
          paymentMethod,
          paymentStatus: isCod ? 'cod_due' : 'pending',
          subtotalInr,
          deliveryFeeInr,
          taxInr,
          discountInr,
          coinsRedeemedInr,
          coinsEarned,
          grandTotalInr,
          couponCode: cleanCoupon,
          scheduledFor,
          deliveryAddressText,
          deliveryLat: Number(body.deliveryLat ?? 23.5969),
          deliveryLng: Number(body.deliveryLng ?? 72.963),
          contactPhone,
          specialInstructions: String(body.specialInstructions ?? '').trim(),
          deliveryOtp: otp,
          estimatedMinutes: restaurant.avgPrepMinutes + 15,
          prepMinutes: restaurant.avgPrepMinutes,
        })
        .returning();

      for (const l of computedLines) {
        await tx.insert(orderItems).values({
          orderId: newOrder.id,
          ...l,
        });
      }

      await tx.insert(orderStatusHistory).values({
        orderId: newOrder.id,
        fromStatus: '',
        toStatus: 'order_placed',
        changedByUserId: user.id,
        actorRole: user.role,
        note: isCod
          ? `Order placed with Cash on Delivery (₹${grandTotalInr} due · ${scheduledFor})`
          : `Order placed; awaiting server payment verification (${paymentMethod.toUpperCase()} · ${scheduledFor})`,
      });

      const [paymentRow] = await tx
        .insert(payments)
        .values({
          orderId: newOrder.id,
          userId: user.id,
          amountInr: grandTotalInr,
          currency: 'INR',
          gateway: isCod ? 'cod' : isLiveRazorpay ? 'razorpay' : 'instant_upi',
          method: paymentMethod,
          status: isCod ? 'cod_due' : 'created',
          razorpayOrderId,
        })
        .returning();

      if (cleanCoupon && discountInr > 0) {
        const couponRow = await tx
          .select()
          .from(coupons)
          .where(eq(coupons.code, cleanCoupon))
          .limit(1);
        if (couponRow.length > 0) {
          await tx
            .update(coupons)
            .set({ usageCount: couponRow[0].usageCount + 1 })
            .where(eq(coupons.id, couponRow[0].id));
        }
      }

      const notifBatch: Array<typeof notifications.$inferInsert> = [
        {
          userId: user.id,
          targetRole: 'customer',
          title: `Order ${orderNumber} Placed`,
          body: `Your order from ${restaurant.name} (₹${grandTotalInr}) has been placed.${
            coinsEarned > 0 ? ` Earn +${coinsEarned} TAQVION Coins on delivery.` : ''
          }`,
          type: 'order',
          referenceId: String(newOrder.id),
        },
      ];
      if (restaurant.ownerUserId) {
        notifBatch.push({
          userId: restaurant.ownerUserId,
          targetRole: 'restaurant_owner',
          title: `New Order ${orderNumber}`,
          body: `Incoming order worth ₹${grandTotalInr} (${paymentMethod.toUpperCase()} · ${scheduledFor}).`,
          type: 'order',
          referenceId: String(newOrder.id),
        });
      }
      await tx.insert(notifications).values(notifBatch);

      return { newOrder, paymentRow, grandTotalInr };
    });

    broadcastEvent(
      [
        `user:${user.id}`,
        `restaurant:${restaurant.id}`,
        'role:founder',
        'role:super_admin',
        'role:admin',
      ],
      'order:created',
      {
        orderId: createdResult.newOrder.id,
        orderNumber: createdResult.newOrder.orderNumber,
        restaurantId: restaurant.id,
        status: createdResult.newOrder.status,
      },
    );

    const instantPayMode = !isCod && !isLiveRazorpay;
    const instantPayToken = instantPayMode
      ? signInstantPayToken(
          createdResult.newOrder.id,
          createdResult.paymentRow.razorpayOrderId,
          createdResult.grandTotalInr,
        )
      : '';
    const upiUri = !isCod
      ? buildUpiPaymentUri({
          merchantUpiId,
          amountInr: createdResult.grandTotalInr,
          orderNumber: createdResult.newOrder.orderNumber,
        })
      : '';

    res.status(201).json({
      order: createdResult.newOrder,
      payment: {
        id: createdResult.paymentRow.id,
        gateway: createdResult.paymentRow.gateway,
        razorpayOrderId: createdResult.paymentRow.razorpayOrderId,
        amountPaise: createdResult.grandTotalInr * 100,
        testMode: instantPayMode,
        instantPayMode,
        instantPayToken,
        merchantUpiId,
        upiUri,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'RAZORPAY_ORDER_FAILED') {
      res.status(502).json({ error: 'Razorpay gateway order creation failed. Please try again or use COD.' });
      return;
    }
    if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') {
      res.status(409).json({ error: 'Your TAQVION Coins balance changed. Please retry checkout.' });
      return;
    }
    console.error('Order creation error:', error);
    res.status(500).json({ error: 'Unable to create order right now.' });
  }
});

// Server-side Payment Verification (Supports Live Razorpay HMAC AND Zero-Key Server-Signed Instant UPI Pay)
customerRoutes.post('/payments/razorpay/verify', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const {
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      instantPayToken,
      utrNumber,
    } = req.body as {
      orderId?: number;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
      instantPayToken?: string;
      utrNumber?: string;
    };

    if (!orderId || !razorpayOrderId || !razorpayPaymentId) {
      res.status(400).json({ error: 'Missing payment verification fields.' });
      return;
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, Number(orderId)), eq(orders.customerUserId, user.id)))
      .limit(1);

    if (orderRows.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = orderRows[0];

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, Number(orderId)))
      .limit(1);
    if (paymentRows.length === 0) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const paymentRow = paymentRows[0];

    if (paymentRow.status === 'captured') {
      res.json({ verified: true, paymentStatus: 'paid', deduplicated: true });
      return;
    }

    if (paymentRow.razorpayOrderId && paymentRow.razorpayOrderId !== razorpayOrderId) {
      res.status(400).json({ error: 'Payment order ID mismatch for this order.' });
      return;
    }

    const rzpSecret = process.env['RAZORPAY_KEY_SECRET'];
    const isLiveGatewayOrder = Boolean(rzpSecret && paymentRow.gateway === 'razorpay');

    if (isLiveGatewayOrder && rzpSecret) {
      if (!razorpaySignature) {
        res.status(400).json({ error: 'Payment signature is required for live verification.' });
        return;
      }
      const expectedSig = crypto
        .createHmac('sha256', rzpSecret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

      if (!safeTimingEqualHex(expectedSig, razorpaySignature)) {
        await db
          .update(payments)
          .set({ status: 'failed', updatedAt: new Date() })
          .where(eq(payments.id, paymentRow.id));
        await db
          .update(orders)
          .set({ paymentStatus: 'failed', updatedAt: new Date() })
          .where(eq(orders.id, Number(orderId)));
        res.status(400).json({ error: 'Invalid payment signature. Order not marked paid.' });
        return;
      }
    } else {
      // Zero-Key Instant UPI QR Pay: verify server-issued HMAC token bound to orderId + total
      const validInstantToken = verifyInstantPayToken(
        order.id,
        razorpayOrderId,
        order.grandTotalInr,
        String(instantPayToken ?? ''),
      );
      if (!validInstantToken) {
        res.status(400).json({
          error: 'Invalid or tampered Instant Pay verification token. Order not marked paid.',
        });
        return;
      }
    }

    const cleanUtr = String(utrNumber ?? '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 40);
    const finalPaymentRef = cleanUtr || razorpayPaymentId;

    await db.transaction(async (tx) => {
      await tx
        .update(payments)
        .set({
          status: 'captured',
          razorpayPaymentId: finalPaymentRef,
          razorpaySignature: razorpaySignature ?? instantPayToken ?? '',
          updatedAt: new Date(),
        })
        .where(eq(payments.id, paymentRow.id));

      await tx
        .update(orders)
        .set({
          paymentStatus: 'paid',
          upiReference: cleanUtr || finalPaymentRef,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, Number(orderId)));
    });

    broadcastEvent([`order:${orderId}`, `user:${user.id}`], 'order:updated', {
      orderId,
      paymentStatus: 'paid',
    });

    res.json({ verified: true, paymentStatus: 'paid', upiReference: cleanUtr || finalPaymentRef });
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({ error: 'Payment verification failed.' });
  }
});

customerRoutes.get('/orders/my', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select({
        order: orders,
        restaurantName: restaurants.name,
        restaurantSlug: restaurants.slug,
        restaurantCover: restaurants.coverImageUrl,
        restaurantAddress: restaurants.address,
      })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(eq(orders.customerUserId, userId))
      .orderBy(desc(orders.createdAt));

    const orderIds = rows.map((r) => r.order.id);
    const items =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];

    const enriched = rows.map((r) => ({
      ...r.order,
      restaurantName: r.restaurantName,
      restaurantSlug: r.restaurantSlug,
      restaurantCover: r.restaurantCover,
      restaurantAddress: r.restaurantAddress,
      items: items.filter((it) => it.orderId === r.order.id),
    }));

    res.json({ orders: enriched });
  } catch (error) {
    console.error('Fetch orders failed:', error);
    res.status(500).json({ error: 'Unable to fetch your orders.' });
  }
});

customerRoutes.get('/orders/:id', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const user = req.dbUser!;
    const found = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (found.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = found[0];
    const isAdmin = isAdminPrivileged(user.role);
    if (order.customerUserId !== user.id && !isAdmin) {
      const [restMatch, dpMatch] = await Promise.all([
        db
          .select()
          .from(restaurants)
          .where(and(eq(restaurants.id, order.restaurantId), eq(restaurants.ownerUserId, user.id)))
          .limit(1),
        order.deliveryPartnerId
          ? db
              .select()
              .from(deliveryPartners)
              .where(
                and(
                  eq(deliveryPartners.id, order.deliveryPartnerId),
                  eq(deliveryPartners.userId, user.id),
                ),
              )
              .limit(1)
          : Promise.resolve([]),
      ]);
      if (restMatch.length === 0 && dpMatch.length === 0) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
    }

    const isTerminal = ['delivered', 'cancelled', 'refunded'].includes(order.status);

    const [restaurantRows, items, history, paymentRows, partnerRows, latestLocation] =
      await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1),
        db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
        db
          .select()
          .from(orderStatusHistory)
          .where(eq(orderStatusHistory.orderId, order.id))
          .orderBy(orderStatusHistory.createdAt),
        db.select().from(payments).where(eq(payments.orderId, order.id)).limit(1),
        order.deliveryPartnerId
          ? db
              .select({
                id: deliveryPartners.id,
                fullName: deliveryPartners.fullName,
                mobile: deliveryPartners.mobile,
                vehicleType: deliveryPartners.vehicleType,
                vehicleNumber: deliveryPartners.vehicleNumber,
                currentLat: deliveryPartners.currentLat,
                currentLng: deliveryPartners.currentLng,
                rating: deliveryPartners.rating,
              })
              .from(deliveryPartners)
              .where(eq(deliveryPartners.id, order.deliveryPartnerId))
              .limit(1)
          : Promise.resolve([]),
        isTerminal
          ? Promise.resolve([])
          : db
              .select()
              .from(deliveryLocations)
              .where(eq(deliveryLocations.orderId, order.id))
              .orderBy(desc(deliveryLocations.recordedAt))
              .limit(1),
      ]);

    const partnerInfo = partnerRows[0]
      ? isTerminal
        ? { ...partnerRows[0], currentLat: null, currentLng: null }
        : partnerRows[0]
      : null;

    res.json({
      order,
      restaurant: restaurantRows[0] ?? null,
      items,
      history,
      payment: paymentRows[0] ?? null,
      deliveryPartner: partnerInfo,
      latestLocation: isTerminal ? null : latestLocation[0] ?? null,
    });
  } catch (error) {
    console.error('Order details error:', error);
    res.status(500).json({ error: 'Unable to fetch order details.' });
  }
});

customerRoutes.post('/orders/:id/cancel', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const user = req.dbUser!;
    const reason = String((req.body as { reason?: string }).reason ?? 'Cancelled by customer').trim();

    const found = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerUserId, user.id)))
      .limit(1);

    if (found.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = found[0];
    if (!['order_placed', 'restaurant_accepted'].includes(order.status)) {
      res.status(400).json({
        error: 'Order cannot be cancelled after preparation has started. Please request support.',
      });
      return;
    }

    if (!canTransitionOrder(order.status, 'cancelled')) {
      res.status(400).json({ error: 'Invalid state transition.' });
      return;
    }

    await db.transaction(async (tx) => {
      const updated = await tx
        .update(orders)
        .set({
          status: 'cancelled',
          cancellationReason: reason,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(orders.id, orderId),
            inArray(orders.status, ['order_placed', 'restaurant_accepted']),
          ),
        )
        .returning({ id: orders.id });

      if (updated.length === 0) {
        throw new Error('ORDER_ALREADY_UPDATED');
      }

      if (order.coinsRedeemedInr > 0) {
        await tx
          .update(users)
          .set({
            loyaltyCoins: sql`${users.loyaltyCoins} + ${order.coinsRedeemedInr}`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      }

      await tx.insert(orderStatusHistory).values({
        orderId,
        fromStatus: order.status,
        toStatus: 'cancelled',
        changedByUserId: user.id,
        actorRole: user.role,
        note:
          order.coinsRedeemedInr > 0
            ? `${reason} (${order.coinsRedeemedInr} TAQVION Coins refunded)`
            : reason,
      });

      if (order.paymentStatus === 'paid') {
        await tx.insert(refunds).values({
          orderId,
          requestedByUserId: user.id,
          amountInr: order.grandTotalInr,
          reason: `Auto-refund requested on cancellation: ${reason}`,
          status: 'requested',
        });
      }
    });

    broadcastEvent(
      [`order:${orderId}`, `restaurant:${order.restaurantId}`, 'role:founder', 'role:super_admin'],
      'order:updated',
      { orderId, status: 'cancelled' },
    );

    res.json({ ok: true, status: 'cancelled' });
  } catch (error) {
    console.error('Cancel order failed:', error);
    res.status(500).json({ error: 'Failed to cancel order.' });
  }
});

customerRoutes.post('/orders/:id/refund', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const user = req.dbUser!;
    const reason = String((req.body as { reason?: string }).reason ?? '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Please explain the reason for refund.' });
      return;
    }

    const found = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerUserId, user.id)))
      .limit(1);
    if (found.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = found[0];
    if (order.paymentStatus !== 'paid') {
      res.status(400).json({ error: 'Only online paid orders are eligible for gateway refund.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      if (canTransitionOrder(order.status, 'refund_processing')) {
        await tx
          .update(orders)
          .set({ status: 'refund_processing', paymentStatus: 'refund_processing', updatedAt: new Date() })
          .where(eq(orders.id, orderId));
        await tx.insert(orderStatusHistory).values({
          orderId,
          fromStatus: order.status,
          toStatus: 'refund_processing',
          changedByUserId: user.id,
          actorRole: user.role,
          note: `Refund requested: ${reason}`,
        });
      }
      const [refRow] = await tx
        .insert(refunds)
        .values({
          orderId,
          requestedByUserId: user.id,
          amountInr: order.grandTotalInr,
          reason,
          status: 'requested',
        })
        .returning();
      return refRow;
    });

    broadcastEvent(['role:founder', 'role:super_admin', `order:${orderId}`], 'notification:new', {
      title: `Refund Request for ${order.orderNumber}`,
    });

    res.status(201).json({ refund: created });
  } catch (error) {
    console.error('Refund request failed:', error);
    res.status(500).json({ error: 'Unable to submit refund request.' });
  }
});

// Verified Order Review Creation (requires delivered order belonging to customer)
customerRoutes.post('/reviews', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { restaurantId, orderId, rating, comment } = req.body as {
      restaurantId?: number;
      orderId?: number;
      rating?: number;
      comment?: string;
    };

    const rId = Number(restaurantId);
    const numRating = Math.max(1, Math.min(5, Math.round(Number(rating ?? 5))));
    if (!rId) {
      res.status(400).json({ error: 'restaurantId is required.' });
      return;
    }

    let verifiedOrderId: number | null = null;
    if (orderId) {
      const ordRows = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.id, Number(orderId)),
            eq(orders.customerUserId, user.id),
            eq(orders.restaurantId, rId),
            eq(orders.status, 'delivered'),
          ),
        )
        .limit(1);
      if (ordRows.length === 0) {
        res.status(403).json({
          error: 'Only delivered orders placed by your account at this restaurant can be reviewed.',
        });
        return;
      }
      const existingReview = await db
        .select()
        .from(reviews)
        .where(and(eq(reviews.orderId, Number(orderId)), eq(reviews.customerUserId, user.id)))
        .limit(1);
      if (existingReview.length > 0) {
        res.status(409).json({ error: 'You have already reviewed this order.' });
        return;
      }
      verifiedOrderId = Number(orderId);
    } else {
      const deliveredAtRest = await db
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.customerUserId, user.id),
            eq(orders.restaurantId, rId),
            eq(orders.status, 'delivered'),
          ),
        )
        .orderBy(desc(orders.createdAt))
        .limit(1);
      if (deliveredAtRest.length === 0) {
        res.status(403).json({
          error: 'Complete at least one delivered order from this restaurant before posting a review.',
        });
        return;
      }
      verifiedOrderId = deliveredAtRest[0].id;
    }

    const inserted = await db
      .insert(reviews)
      .values({
        restaurantId: rId,
        orderId: verifiedOrderId,
        customerUserId: user.id,
        rating: numRating,
        comment: String(comment ?? '').trim(),
      })
      .returning();

    const allReviews = await db.select().from(reviews).where(eq(reviews.restaurantId, rId));
    const avg =
      allReviews.reduce((sum, r) => sum + r.rating, 0) / Math.max(1, allReviews.length);
    await db
      .update(restaurants)
      .set({
        rating: Number(avg.toFixed(1)),
        reviewCount: allReviews.length,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, rId));

    res.status(201).json({ review: inserted[0] });
  } catch (error) {
    console.error('Create review failed:', error);
    res.status(500).json({ error: 'Unable to submit review.' });
  }
});

customerRoutes.get('/support-tickets', async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.userId, req.dbUser!.id))
    .orderBy(desc(supportTickets.createdAt));
  res.json({ tickets: rows });
});

customerRoutes.post('/support-tickets', async (req: AuthRequest, res) => {
  try {
    const { subject, category, message, orderId } = req.body as {
      subject?: string;
      category?: string;
      message?: string;
      orderId?: number;
    };
    if (!subject?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Subject and message are required.' });
      return;
    }
    const created = await db
      .insert(supportTickets)
      .values({
        userId: req.dbUser!.id,
        orderId: orderId ? Number(orderId) : null,
        subject: subject.trim(),
        category: category?.trim() || 'Order Issue',
        message: message.trim(),
        status: 'open',
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'founder',
      title: 'New Support Ticket',
      body: `${req.dbUser!.fullName}: ${subject.trim()}`,
      type: 'support',
      referenceId: String(created[0].id),
    });

    res.status(201).json({ ticket: created[0] });
  } catch (error) {
    console.error('Ticket creation failed:', error);
    res.status(500).json({ error: 'Unable to open support ticket.' });
  }
});

// Scoped Notification Read (prevents IDOR across users/roles)
customerRoutes.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const user = req.dbUser!;
    const roleTargets =
      user.role === 'founder' ? ['founder', 'super_admin'] : [user.role];

    const updated = await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.id, id),
          or(
            eq(notifications.userId, user.id),
            and(isNull(notifications.userId), inArray(notifications.targetRole, roleTargets)),
          ),
        ),
      )
      .returning({ id: notifications.id });

    if (updated.length === 0) {
      res.status(404).json({ error: 'Notification not found or not accessible.' });
      return;
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Notification mark read failed:', error);
    res.status(500).json({ error: 'Unable to update notification.' });
  }
});

// Razorpay Webhook Router (unauthenticated endpoint verified via HMAC timing-safe signature)
export const webhookRoutes = Router();

webhookRoutes.post('/webhooks/razorpay', async (req, res) => {
  try {
    const secret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const rawBody = (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body);

    if (!secret) {
      res.status(503).json({ error: 'Webhook secret not configured on server.' });
      return;
    }

    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const isValid = safeTimingEqualHex(expected, signature);
    const payload = req.body as {
      event?: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string } };
        refund?: { entity?: { id?: string; payment_id?: string } };
      };
    };

    const headerEventId = String(req.headers['x-razorpay-event-id'] ?? '').trim();
    const deterministicHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const eventId = headerEventId || `sha256_${deterministicHash}`;

    const existing = await db
      .select()
      .from(paymentWebhookEvents)
      .where(eq(paymentWebhookEvents.eventId, eventId))
      .limit(1);
    if (existing.length > 0) {
      res.json({ status: 'duplicate_ignored' });
      return;
    }

    await db.insert(paymentWebhookEvents).values({
      eventId,
      eventType: String(payload.event ?? 'unknown'),
      payloadJson: rawBody,
      signatureValid: isValid,
      processed: false,
    });

    if (!isValid) {
      res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
      return;
    }

    const paymentEntity = payload.payload?.payment?.entity;
    const refundEntity = payload.payload?.refund?.entity;

    if (payload.event === 'payment.captured' && paymentEntity?.order_id) {
      const pRows = await db
        .select()
        .from(payments)
        .where(eq(payments.razorpayOrderId, paymentEntity.order_id))
        .limit(1);
      if (pRows.length > 0) {
        await db.transaction(async (tx) => {
          await tx
            .update(payments)
            .set({
              status: 'captured',
              razorpayPaymentId: paymentEntity.id ?? '',
              updatedAt: new Date(),
            })
            .where(eq(payments.id, pRows[0].id));
          await tx
            .update(orders)
            .set({ paymentStatus: 'paid', updatedAt: new Date() })
            .where(eq(orders.id, pRows[0].orderId));
        });
      }
    } else if (payload.event === 'payment.failed' && paymentEntity?.order_id) {
      const pRows = await db
        .select()
        .from(payments)
        .where(eq(payments.razorpayOrderId, paymentEntity.order_id))
        .limit(1);
      if (pRows.length > 0) {
        await db.transaction(async (tx) => {
          await tx
            .update(payments)
            .set({ status: 'failed', updatedAt: new Date() })
            .where(eq(payments.id, pRows[0].id));
          await tx
            .update(orders)
            .set({ paymentStatus: 'failed', updatedAt: new Date() })
            .where(eq(orders.id, pRows[0].orderId));
        });
      }
    } else if (payload.event === 'refund.processed' && refundEntity?.payment_id) {
      const pRows = await db
        .select()
        .from(payments)
        .where(eq(payments.razorpayPaymentId, refundEntity.payment_id))
        .limit(1);
      if (pRows.length > 0) {
        await db.transaction(async (tx) => {
          await tx
            .update(payments)
            .set({ status: 'refunded', updatedAt: new Date() })
            .where(eq(payments.id, pRows[0].id));
          await tx
            .update(orders)
            .set({ status: 'refunded', paymentStatus: 'refunded', updatedAt: new Date() })
            .where(eq(orders.id, pRows[0].orderId));
        });
      }
    }

    await db
      .update(paymentWebhookEvents)
      .set({ processed: true })
      .where(eq(paymentWebhookEvents.eventId, eventId));

    res.json({ status: 'ok' });
  } catch (error) {
    console.error('Webhook processing error:', error);
    res.status(500).json({ error: 'Webhook error' });
  }
});
