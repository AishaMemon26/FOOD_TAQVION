import { Router } from 'express';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  appSettings,
  banners,
  coupons,
  cuisines,
  deliveryPartners,
  deliveryZones,
  foodCategories,
  menuItems,
  notifications,
  restaurantApplications,
  restaurantSubscriptions,
  restaurants,
  reviews,
  subscriptionPlans,
  users,
} from '../../db/schema.ts';
import { ensureSeeded } from '../seed.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import { broadcastEvent } from '../realtime.ts';

export const publicRoutes = Router();

publicRoutes.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'taqvion-food-api' });
});

publicRoutes.get('/catalog', async (_req, res) => {
  try {
    await ensureSeeded();

    const [
      restaurantList,
      allSubs,
      bannerList,
      cuisineList,
      categoryList,
      zoneList,
      couponList,
      popularDishes,
      specialOffers,
      allAvailableDishes,
      planList,
      settingsList,
    ] = await Promise.all([
      db
        .select()
        .from(restaurants)
        .where(and(eq(restaurants.isApproved, true), eq(restaurants.status, 'approved')))
        .orderBy(desc(restaurants.rating)),
      db.select().from(restaurantSubscriptions).orderBy(desc(restaurantSubscriptions.createdAt)),
      db.select().from(banners).where(eq(banners.isActive, true)).orderBy(banners.displayOrder),
      db.select().from(cuisines).where(eq(cuisines.isActive, true)).orderBy(cuisines.displayOrder),
      db
        .select()
        .from(foodCategories)
        .where(eq(foodCategories.isActive, true))
        .orderBy(foodCategories.displayOrder),
      db.select().from(deliveryZones).where(eq(deliveryZones.isActive, true)),
      db.select().from(coupons).where(eq(coupons.isActive, true)),
      db
        .select({
          id: menuItems.id,
          restaurantId: menuItems.restaurantId,
          restaurantName: restaurants.name,
          restaurantSlug: restaurants.slug,
          name: menuItems.name,
          description: menuItems.description,
          priceInr: menuItems.priceInr,
          discountPriceInr: menuItems.discountPriceInr,
          imageUrl: menuItems.imageUrl,
          isVeg: menuItems.isVeg,
          categoryName: menuItems.categoryName,
          prepMinutes: menuItems.prepMinutes,
        })
        .from(menuItems)
        .innerJoin(restaurants, eq(menuItems.restaurantId, restaurants.id))
        .where(
          and(
            eq(menuItems.isPopular, true),
            eq(menuItems.isAvailable, true),
            eq(restaurants.isApproved, true),
          ),
        )
        .limit(8),
      db
        .select({
          id: menuItems.id,
          restaurantId: menuItems.restaurantId,
          restaurantName: restaurants.name,
          restaurantSlug: restaurants.slug,
          name: menuItems.name,
          description: menuItems.description,
          priceInr: menuItems.priceInr,
          discountPriceInr: menuItems.discountPriceInr,
          imageUrl: menuItems.imageUrl,
          isVeg: menuItems.isVeg,
          categoryName: menuItems.categoryName,
          prepMinutes: menuItems.prepMinutes,
        })
        .from(menuItems)
        .innerJoin(restaurants, eq(menuItems.restaurantId, restaurants.id))
        .where(
          and(
            isNotNull(menuItems.discountPriceInr),
            eq(menuItems.isAvailable, true),
            eq(restaurants.isApproved, true),
          ),
        )
        .limit(8),
      db
        .select({
          id: menuItems.id,
          restaurantId: menuItems.restaurantId,
          restaurantName: restaurants.name,
          restaurantSlug: restaurants.slug,
          name: menuItems.name,
          description: menuItems.description,
          priceInr: menuItems.priceInr,
          discountPriceInr: menuItems.discountPriceInr,
          imageUrl: menuItems.imageUrl,
          isVeg: menuItems.isVeg,
          categoryName: menuItems.categoryName,
          prepMinutes: menuItems.prepMinutes,
        })
        .from(menuItems)
        .innerJoin(restaurants, eq(menuItems.restaurantId, restaurants.id))
        .where(
          and(
            eq(menuItems.isAvailable, true),
            eq(menuItems.isSoldOut, false),
            eq(restaurants.isApproved, true),
          ),
        )
        .limit(32),
      db.select().from(subscriptionPlans).where(eq(subscriptionPlans.isActive, true)),
      db.select().from(appSettings),
    ]);

    const now = new Date();
    const latestSubByRest = new Map<number, typeof allSubs[number]>();
    for (const s of allSubs) {
      if (!latestSubByRest.has(s.restaurantId)) {
        latestSubByRest.set(s.restaurantId, s);
      }
    }

    // Hide restaurants whose subscription is strictly expired/past grace period from active ordering catalog
    const activeRestaurants = restaurantList
      .map((r) => {
        const sub = latestSubByRest.get(r.id);
        let subStatus = 'active';
        if (sub) {
          if (sub.status === 'expired' || sub.status === 'cancelled' || now > new Date(sub.graceEndDate)) {
            subStatus = 'expired';
          } else if (now > new Date(sub.expiryDate)) {
            subStatus = 'grace_period';
          } else {
            subStatus = sub.status;
          }
        }
        return { ...r, subscriptionStatus: subStatus };
      })
      .filter((r) => r.subscriptionStatus !== 'expired');

    const activeRestIds = new Set(activeRestaurants.map((r) => r.id));

    const settingsMap: Record<string, string> = {
      merchant_upi_id: 'taqvionfood@upi',
      cashback_percent: '5',
      max_coin_redeem_percent: '20',
      support_whatsapp: '+91 98250 11223',
      gst_percent: '5',
    };
    for (const s of settingsList) {
      settingsMap[s.key] = s.value;
    }
    settingsMap['razorpay_live_enabled'] =
      Boolean(process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']) ? 'true' : 'false';

    res.json({
      restaurants: activeRestaurants,
      banners: bannerList,
      cuisines: cuisineList,
      categories: categoryList,
      zones: zoneList,
      coupons: couponList,
      popularDishes: popularDishes.filter((d) => activeRestIds.has(d.restaurantId)),
      specialOffers: specialOffers.filter((d) => activeRestIds.has(d.restaurantId)),
      allDishes: allAvailableDishes.filter((d) => activeRestIds.has(d.restaurantId)),
      subscriptionPlans: planList,
      settings: settingsMap,
    });
  } catch (error) {
    console.error('Failed to fetch catalog:', error);
    res.status(500).json({ error: 'Unable to load catalog right now.' });
  }
});

publicRoutes.get('/restaurants/:slug', async (req, res) => {
  try {
    await ensureSeeded();
    const { slug } = req.params;
    const found = await db.select().from(restaurants).where(eq(restaurants.slug, slug)).limit(1);
    if (found.length === 0 || !found[0].isApproved) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }
    const restaurant = found[0];
    const [items, reviewList, subRows, settingsRows] = await Promise.all([
      db
        .select()
        .from(menuItems)
        .where(eq(menuItems.restaurantId, restaurant.id))
        .orderBy(menuItems.categoryName, menuItems.name),
      db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          comment: reviews.comment,
          restaurantReply: reviews.restaurantReply,
          isFlagged: reviews.isFlagged,
          createdAt: reviews.createdAt,
          customerName: users.fullName,
        })
        .from(reviews)
        .innerJoin(users, eq(reviews.customerUserId, users.id))
        .where(eq(reviews.restaurantId, restaurant.id))
        .orderBy(desc(reviews.createdAt))
        .limit(20),
      db
        .select()
        .from(restaurantSubscriptions)
        .where(eq(restaurantSubscriptions.restaurantId, restaurant.id))
        .orderBy(desc(restaurantSubscriptions.createdAt))
        .limit(1),
      db.select().from(appSettings),
    ]);

    const now = new Date();
    const sub = subRows[0];
    let subscriptionStatus = 'active';
    if (sub && (sub.status === 'expired' || sub.status === 'cancelled' || now > new Date(sub.graceEndDate))) {
      subscriptionStatus = 'expired';
    } else if (sub && now > new Date(sub.expiryDate)) {
      subscriptionStatus = 'grace_period';
    }

    const settingsMap = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));

    res.json({
      restaurant: { ...restaurant, subscriptionStatus },
      menuItems: items,
      reviews: reviewList,
      rewardsConfig: {
        cashbackPercent: Number(settingsMap['cashback_percent'] ?? 5),
        maxCoinRedeemPercent: Number(settingsMap['max_coin_redeem_percent'] ?? 20),
      },
    });
  } catch (error) {
    console.error('Failed to load restaurant detail:', error);
    res.status(500).json({ error: 'Unable to load restaurant details.' });
  }
});

publicRoutes.post('/coupons/validate', async (req, res) => {
  try {
    const { code, subtotalInr } = req.body as { code?: string; subtotalInr?: number };
    const cleanCode = (code ?? '').trim().toUpperCase();
    const subtotal = Number(subtotalInr ?? 0);
    if (!cleanCode) {
      res.status(400).json({ error: 'Enter a coupon code.' });
      return;
    }

    const found = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.code, cleanCode), eq(coupons.isActive, true)))
      .limit(1);

    if (found.length === 0) {
      res.status(404).json({ error: 'Invalid or expired coupon code.' });
      return;
    }

    const coupon = found[0];
    if (coupon.validUntil && new Date(coupon.validUntil) < new Date()) {
      res.status(400).json({ error: 'This coupon has expired.' });
      return;
    }
    if (subtotal < coupon.minOrderInr) {
      res.status(400).json({ error: `Minimum order ₹${coupon.minOrderInr} required for ${coupon.code}.` });
      return;
    }

    const rawDiscount =
      coupon.discountType === 'percent'
        ? Math.round((subtotal * coupon.discountValue) / 100)
        : coupon.discountValue;
    const discountInr = Math.min(rawDiscount, coupon.maxDiscountInr);

    res.json({
      valid: true,
      code: coupon.code,
      title: coupon.title,
      discountInr,
    });
  } catch (error) {
    console.error('Coupon validation failed:', error);
    res.status(500).json({ error: 'Could not validate coupon.' });
  }
});

// Partner Onboarding Portals (Authenticated so applications link cleanly to user identity)
publicRoutes.get('/onboarding/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [restaurantApps, partnerApps] = await Promise.all([
      db
        .select()
        .from(restaurantApplications)
        .where(eq(restaurantApplications.applicantUserId, userId))
        .orderBy(desc(restaurantApplications.createdAt)),
      db
        .select()
        .from(deliveryPartners)
        .where(eq(deliveryPartners.userId, userId))
        .orderBy(desc(deliveryPartners.createdAt)),
    ]);
    res.json({ restaurantApplications: restaurantApps, deliveryApplications: partnerApps });
  } catch (error) {
    console.error('Failed to fetch onboarding status:', error);
    res.status(500).json({ error: 'Unable to fetch onboarding status.' });
  }
});

publicRoutes.post('/onboarding/restaurant', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const body = req.body as Record<string, unknown>;
    const restaurantName = String(body.restaurantName ?? '').trim();
    const ownerName = String(body.ownerName ?? user.fullName).trim();
    const mobile = String(body.mobile ?? '').trim();
    const email = String(body.email ?? user.email).trim();
    const address = String(body.address ?? '').trim();
    const city = String(body.city ?? 'Himatnagar').trim();
    const district = String(body.district ?? 'Sabarkantha').trim();
    const postalCode = String(body.postalCode ?? '383001').trim();
    const lat = Number.isFinite(Number(body.lat)) ? Number(body.lat) : 23.5969;
    const lng = Number.isFinite(Number(body.lng)) ? Number(body.lng) : 72.963;
    const category = String(body.category ?? 'Restaurant').trim();
    const cuisine = String(body.cuisine ?? 'Gujarati').trim();
    const openingHours = String(body.openingHours ?? '10:00 AM - 11:00 PM').trim();
    const fssaiNumber = String(body.fssaiNumber ?? '').trim();
    const identityDocRef = String(body.identityDocRef ?? '').trim();
    const bankAccountMask = String(body.bankAccountMask ?? '').trim();

    if (!restaurantName || !ownerName || !mobile || !address || !fssaiNumber) {
      res.status(400).json({
        error: 'Restaurant name, owner name, mobile, address, and FSSAI number are required.',
      });
      return;
    }

    const created = await db
      .insert(restaurantApplications)
      .values({
        applicantUserId: user.id,
        restaurantName,
        ownerName,
        mobile,
        email,
        address,
        city,
        district,
        postalCode,
        lat,
        lng,
        category,
        cuisine,
        openingHours,
        fssaiNumber,
        identityDocRef,
        bankAccountMask,
        status: 'submitted',
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'founder',
      title: 'New Restaurant Partner Application',
      body: `${restaurantName} (${city}) submitted onboarding documents for approval.`,
      type: 'admin_alert',
      referenceId: String(created[0].id),
    });

    broadcastEvent(['role:founder', 'role:super_admin', 'role:admin'], 'notification:new', {
      title: 'New Restaurant Application',
      restaurantName,
    });

    res.status(201).json({ application: created[0] });
  } catch (error) {
    console.error('Restaurant onboarding failed:', error);
    res.status(500).json({ error: 'Unable to submit restaurant application.' });
  }
});

publicRoutes.post('/onboarding/delivery', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const body = req.body as Record<string, unknown>;
    const fullName = String(body.fullName ?? user.fullName).trim();
    const mobile = String(body.mobile ?? '').trim();
    const email = String(body.email ?? user.email).trim();
    const address = String(body.address ?? '').trim();
    const vehicleType = String(body.vehicleType ?? 'Two-Wheeler').trim();
    const vehicleNumber = String(body.vehicleNumber ?? '').trim().toUpperCase();
    const licenseNumber = String(body.licenseNumber ?? '').trim().toUpperCase();
    const emergencyContact = String(body.emergencyContact ?? '').trim();
    const bankAccountMask = String(body.bankAccountMask ?? '').trim();
    const zoneName = String(body.zoneName ?? 'Himatnagar Central').trim();

    if (!fullName || !mobile || !vehicleNumber || !licenseNumber) {
      res.status(400).json({
        error: 'Full name, mobile number, vehicle registration, and driving licence number are required.',
      });
      return;
    }

    const existing = await db
      .select()
      .from(deliveryPartners)
      .where(eq(deliveryPartners.userId, user.id))
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'A delivery partner profile already exists for your account.' });
      return;
    }

    const created = await db
      .insert(deliveryPartners)
      .values({
        userId: user.id,
        fullName,
        mobile,
        email,
        address,
        vehicleType,
        vehicleNumber,
        licenseNumber,
        emergencyContact,
        bankAccountMask,
        zoneName,
        isOnline: false,
        isApproved: false,
        approvalStatus: 'pending',
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'founder',
      title: 'New Delivery Partner Application',
      body: `${fullName} applied for ${zoneName} (${vehicleNumber}).`,
      type: 'admin_alert',
      referenceId: String(created[0].id),
    });

    broadcastEvent(['role:founder', 'role:super_admin', 'role:admin'], 'notification:new', {
      title: 'New Delivery Partner Application',
      fullName,
    });

    res.status(201).json({ partner: created[0] });
  } catch (error) {
    console.error('Delivery onboarding failed:', error);
    res.status(500).json({ error: 'Unable to submit delivery partner application.' });
  }
});
