import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appSettings,
  banners,
  coupons,
  cuisines,
  deliveryPartners,
  deliveryZones,
  foodCategories,
  menuItems,
  restaurantSubscriptions,
  restaurants,
  subscriptionPayments,
  subscriptionPlans,
} from '../db/schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    console.error('Seed check error:', err);
  });
  return seedPromise;
}

async function ensureDefaultPlatformSettings(): Promise<void> {
  await db
    .insert(appSettings)
    .values([
      { key: 'platform_commission_percent', value: '0' },
      { key: 'gst_percent', value: '5' },
      { key: 'default_delivery_fee_inr', value: '25' },
      { key: 'support_whatsapp', value: '+91 98250 11223' },
      { key: 'primary_region', value: 'Himatnagar & Sabarkantha, Gujarat' },
      { key: 'merchant_upi_id', value: 'taqvionfood@upi' },
      { key: 'cashback_percent', value: '5' },
      { key: 'max_coin_redeem_percent', value: '20' },
    ])
    .onConflictDoNothing();
}

async function runSeed(): Promise<void> {
  await ensureDefaultPlatformSettings();
  const existing = await db.select({ value: count() }).from(restaurants);
  if (Number(existing[0]?.value ?? 0) > 0) {
    return;
  }

  // 1. Cuisines & Categories
  await db
    .insert(cuisines)
    .values([
      { name: 'Kathiyawadi', slug: 'kathiyawadi', displayOrder: 1 },
      { name: 'Biryani', slug: 'biryani', displayOrder: 2 },
      { name: 'North Indian', slug: 'north-indian', displayOrder: 3 },
      { name: 'Pizza & Cafe', slug: 'pizza-cafe', displayOrder: 4 },
      { name: 'South Indian', slug: 'south-indian', displayOrder: 5 },
      { name: 'Gujarati Thali', slug: 'gujarati-thali', displayOrder: 6 },
    ])
    .onConflictDoNothing();

  await db
    .insert(foodCategories)
    .values([
      { name: 'Thali & Combos', slug: 'thali-combos', displayOrder: 1 },
      { name: 'Biryani & Rice', slug: 'biryani-rice', displayOrder: 2 },
      { name: 'Woodfire Pizza', slug: 'woodfire-pizza', displayOrder: 3 },
      { name: 'Dosa & Chai', slug: 'dosa-chai', displayOrder: 4 },
      { name: 'Paneer & Curries', slug: 'paneer-curries', displayOrder: 5 },
      { name: 'Breads & Rotla', slug: 'breads-rotla', displayOrder: 6 },
    ])
    .onConflictDoNothing();

  // 2. Delivery Zones in Himatnagar & Sabarkantha
  await db.insert(deliveryZones).values([
    {
      name: 'Himatnagar Central',
      city: 'Himatnagar',
      district: 'Sabarkantha',
      centerLat: 23.5969,
      centerLng: 72.963,
      radiusKm: 8,
      baseDeliveryFeeInr: 20,
      perKmFeeInr: 5,
      minOrderInr: 99,
    },
    {
      name: 'Motipura & NH-48 Corridor',
      city: 'Himatnagar',
      district: 'Sabarkantha',
      centerLat: 23.583,
      centerLng: 72.9715,
      radiusKm: 10,
      baseDeliveryFeeInr: 25,
      perKmFeeInr: 6,
      minOrderInr: 129,
    },
    {
      name: 'Idar Heritage Zone',
      city: 'Idar',
      district: 'Sabarkantha',
      centerLat: 23.835,
      centerLng: 73.001,
      radiusKm: 9,
      baseDeliveryFeeInr: 25,
      perKmFeeInr: 6,
      minOrderInr: 120,
    },
    {
      name: 'Prantij & Talod Belt',
      city: 'Prantij',
      district: 'Sabarkantha',
      centerLat: 23.437,
      centerLng: 72.858,
      radiusKm: 12,
      baseDeliveryFeeInr: 30,
      perKmFeeInr: 7,
      minOrderInr: 149,
    },
  ]);

  // 3. Subscription Plans
  const plans = await db
    .insert(subscriptionPlans)
    .values([
      {
        name: 'Starter Monthly',
        billingCycle: 'monthly',
        priceInr: 999,
        durationDays: 30,
        gracePeriodDays: 5,
        featuresJson: JSON.stringify([
          '0% platform commission on all orders',
          'Real-time kitchen order display',
          'Unlimited menu items & variants',
          'Standard Himatnagar discovery listing',
        ]),
      },
      {
        name: 'Growth Yearly',
        billingCycle: 'yearly',
        priceInr: 9999,
        durationDays: 365,
        gracePeriodDays: 10,
        featuresJson: JSON.stringify([
          '0% platform commission + 2 months free',
          'Priority placement in Sabarkantha feeds',
          'Platform + own delivery staff support',
          'Automated GST & payout invoicing',
        ]),
      },
      {
        name: 'Enterprise Multi-Outlet',
        billingCycle: 'custom',
        priceInr: 24999,
        durationDays: 365,
        gracePeriodDays: 15,
        featuresJson: JSON.stringify([
          'Up to 5 branches across Gujarat',
          'Dedicated partner success onboarding',
          'Custom coupon campaigns & banners',
          'Priority dispatch & analytics export',
        ]),
      },
    ])
    .returning();

  // 4. Restaurants
  const insertedRestaurants = await db
    .insert(restaurants)
    .values([
      {
        name: 'Royal Kathiyawad Rasoi',
        slug: 'royal-kathiyawad-rasoi',
        description:
          'Authentic Kathiyawadi thalis, hand-pounded bajra rotla, and fresh seasonal keri ras served hot from Motipura Circle.',
        cuisine: 'Kathiyawadi',
        category: 'Gujarati Thali',
        phone: '+91 98250 44101',
        email: 'kitchen@royalkathiyawad.in',
        address: 'Shop 4, Motipura Circle, NH-48, Himatnagar',
        city: 'Himatnagar',
        district: 'Sabarkantha',
        postalCode: '383001',
        lat: 23.5882,
        lng: 72.9695,
        openingHours: '10:30 AM - 10:30 PM',
        coverImageUrl: '/src/assets/images/restaurant_royal_kathiyawad_1797004636531.jpg',
        rating: 4.8,
        reviewCount: 412,
        minOrderAmount: 149,
        deliveryFee: 20,
        avgPrepMinutes: 22,
        isVegOnly: true,
        isOpen: true,
        isApproved: true,
        status: 'approved',
        deliveryMode: 'both',
        fssaiNumber: '10724026000412',
        commissionRate: 0,
      },
      {
        name: 'Saffron Handi Biryani',
        slug: 'saffron-handi-biryani',
        description:
          'Slow-cooked saffron dum biryani sealed in earthen and copper handis with aromatic spices and cool mint raita.',
        cuisine: 'Biryani',
        category: 'Mughlai & Biryani',
        phone: '+91 98250 44102',
        email: 'orders@saffronhandi.in',
        address: '12, Sahakari Jin Complex, Station Road, Himatnagar',
        city: 'Himatnagar',
        district: 'Sabarkantha',
        postalCode: '383001',
        lat: 23.5994,
        lng: 72.9612,
        openingHours: '11:30 AM - 11:30 PM',
        coverImageUrl: '/src/assets/images/restaurant_saffron_biryani_1797004634670.jpg',
        rating: 4.7,
        reviewCount: 328,
        minOrderAmount: 179,
        deliveryFee: 25,
        avgPrepMinutes: 26,
        isVegOnly: false,
        isOpen: true,
        isApproved: true,
        status: 'approved',
        deliveryMode: 'platform',
        fssaiNumber: '10724026000518',
        commissionRate: 0,
      },
      {
        name: 'Urban Crust Woodfire',
        slug: 'urban-crust-woodfire',
        description:
          '48-hour fermented sourdough wood-fired pizzas topped with smoky tandoori paneer, roasted peppers, and fresh basil.',
        cuisine: 'Pizza & Cafe',
        category: 'Artisan Pizzeria',
        phone: '+91 98250 44103',
        email: 'hello@urbancrust.in',
        address: 'Ground Floor, Skywalk Arcade, Mehtapura, Himatnagar',
        city: 'Himatnagar',
        district: 'Sabarkantha',
        postalCode: '383001',
        lat: 23.6052,
        lng: 72.9531,
        openingHours: '11:00 AM - 11:00 PM',
        coverImageUrl: '/src/assets/images/restaurant_urban_crust_1797004636620.jpg',
        rating: 4.6,
        reviewCount: 254,
        minOrderAmount: 199,
        deliveryFee: 30,
        avgPrepMinutes: 24,
        isVegOnly: true,
        isOpen: true,
        isApproved: true,
        status: 'approved',
        deliveryMode: 'platform',
        fssaiNumber: '10724026000609',
        commissionRate: 0,
      },
      {
        name: 'Kulhad Chai & Dakshin Cafe',
        slug: 'kulhad-chai-dakshin-cafe',
        description:
          'Crisp golden ghee roast masala dosas, steaming sambar, and fresh cardamom kulhad chai crafted all day.',
        cuisine: 'South Indian',
        category: 'Cafe & Tiffin',
        phone: '+91 98250 44104',
        email: 'care@kulhadchai.in',
        address: 'Opposite Civil Hospital Gate, Himatnagar',
        city: 'Himatnagar',
        district: 'Sabarkantha',
        postalCode: '383001',
        lat: 23.5931,
        lng: 72.9658,
        openingHours: '07:30 AM - 10:30 PM',
        coverImageUrl: '/src/assets/images/restaurant_chai_street_1797004634932.jpg',
        rating: 4.7,
        reviewCount: 519,
        minOrderAmount: 99,
        deliveryFee: 15,
        avgPrepMinutes: 16,
        isVegOnly: true,
        isOpen: true,
        isApproved: true,
        status: 'approved',
        deliveryMode: 'both',
        fssaiNumber: '10724026000722',
        commissionRate: 0,
      },
      {
        name: 'Desi Zaika Dhaba & Thali',
        slug: 'desi-zaika-dhaba',
        description:
          'Slow-simmered dal makhani, rich butter paneer masala, jeera basmati, and flaky tandoori laccha parathas.',
        cuisine: 'North Indian',
        category: 'Punjabi & North Indian',
        phone: '+91 98250 44105',
        email: 'desk@desizaika.in',
        address: 'Sabarkantha Highway Plaza, Prantij Road, Himatnagar',
        city: 'Himatnagar',
        district: 'Sabarkantha',
        postalCode: '383205',
        lat: 23.5625,
        lng: 72.948,
        openingHours: '11:00 AM - 11:30 PM',
        coverImageUrl: '/src/assets/images/dish_signature_thali_1797004637493.jpg',
        rating: 4.5,
        reviewCount: 198,
        minOrderAmount: 159,
        deliveryFee: 25,
        avgPrepMinutes: 28,
        isVegOnly: true,
        isOpen: true,
        isApproved: true,
        status: 'approved',
        deliveryMode: 'platform',
        fssaiNumber: '10724026000835',
        commissionRate: 0,
      },
    ])
    .returning();

  // 5. Menu Items
  const [royal, saffron, crust, dakshin, zaika] = insertedRestaurants;

  await db.insert(menuItems).values([
    {
      restaurantId: royal.id,
      categoryName: 'Thali & Combos',
      name: 'Maharaja Kathiyawadi Brass Thali',
      description:
        '2 bajra rotlas with white makkhan, sev tameta, lasaniya bateta, dal fry, jeera rice, papad, and chilled chaas.',
      priceInr: 249,
      discountPriceInr: 219,
      imageUrl: '/src/assets/images/restaurant_royal_kathiyawad_1797004636531.jpg',
      isVeg: true,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: 'Standard Thali', deltaInr: 0 },
        { name: 'With Keri Ras Bowl', deltaInr: 60 },
      ]),
      addonsJson: JSON.stringify([
        { name: 'Extra Bajra Rotla', priceInr: 30 },
        { name: 'Masala Chaas Bottle', priceInr: 25 },
      ]),
      prepMinutes: 18,
    },
    {
      restaurantId: royal.id,
      categoryName: 'Paneer & Curries',
      name: 'Sev Tameta & Ghee Bajra Rotla',
      description: 'Classic Sabarkantha comfort meal cooked in pure groundnut oil with crispy ratlami sev.',
      priceInr: 165,
      imageUrl: '/src/assets/images/restaurant_royal_kathiyawad_1797004636531.jpg',
      isVeg: true,
      isPopular: false,
      variantsJson: JSON.stringify([
        { name: '2 Rotla Combo', deltaInr: 0 },
        { name: '3 Rotla Family Pack', deltaInr: 45 },
      ]),
      addonsJson: JSON.stringify([{ name: 'White Butter Cube', priceInr: 20 }]),
      prepMinutes: 15,
    },
    {
      restaurantId: saffron.id,
      categoryName: 'Biryani & Rice',
      name: 'Hyderabadi Saffron Chicken Dum Biryani',
      description: 'Long-grain aged basmati layered with marinated chicken, saffron milk, mint, and burhani raita.',
      priceInr: 310,
      discountPriceInr: 279,
      imageUrl: '/src/assets/images/restaurant_saffron_biryani_1797004634670.jpg',
      isVeg: false,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: 'Single Handi (500g)', deltaInr: 0 },
        { name: 'Family Handi (950g)', deltaInr: 210 },
      ]),
      addonsJson: JSON.stringify([
        { name: 'Extra Boiled Egg', priceInr: 25 },
        { name: 'Mirchi Ka Salan', priceInr: 35 },
      ]),
      prepMinutes: 25,
    },
    {
      restaurantId: saffron.id,
      categoryName: 'Biryani & Rice',
      name: 'Subz Paneer Zafrani Dum Biryani',
      description: 'Chargrilled malai paneer cubes and garden vegetables slow-steamed in aromatic dum handi.',
      priceInr: 259,
      imageUrl: '/src/assets/images/restaurant_saffron_biryani_1797004634670.jpg',
      isVeg: true,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: 'Regular Handi', deltaInr: 0 },
        { name: 'Jumbo Handi', deltaInr: 170 },
      ]),
      addonsJson: JSON.stringify([{ name: 'Cucumber Mint Raita', priceInr: 30 }]),
      prepMinutes: 22,
    },
    {
      restaurantId: crust.id,
      categoryName: 'Woodfire Pizza',
      name: 'Tandoori Paneer Sourdough Pizza',
      description: 'Charred sourdough crust, San Marzano tomato sauce, smoky paneer tikka, bell peppers, and mozzarella.',
      priceInr: 349,
      discountPriceInr: 299,
      imageUrl: '/src/assets/images/restaurant_urban_crust_1797004636620.jpg',
      isVeg: true,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: 'Medium (10 inch)', deltaInr: 0 },
        { name: 'Large (13 inch)', deltaInr: 140 },
      ]),
      addonsJson: JSON.stringify([
        { name: 'Extra Mozzarella Burst', priceInr: 65 },
        { name: 'Jalapeno & Garlic Dip', priceInr: 35 },
      ]),
      prepMinutes: 20,
    },
    {
      restaurantId: crust.id,
      categoryName: 'Woodfire Pizza',
      name: 'Classic Margherita Napoletana',
      description: 'Fresh buffalo mozzarella, hand-torn basil leaves, and extra virgin olive oil drizzle.',
      priceInr: 269,
      imageUrl: '/src/assets/images/restaurant_urban_crust_1797004636620.jpg',
      isVeg: true,
      isPopular: false,
      variantsJson: JSON.stringify([{ name: 'Medium (10 inch)', deltaInr: 0 }]),
      addonsJson: JSON.stringify([{ name: 'Chilli Oregano Oil', priceInr: 25 }]),
      prepMinutes: 18,
    },
    {
      restaurantId: dakshin.id,
      categoryName: 'Dosa & Chai',
      name: 'Ghee Roast Mysore Masala Dosa',
      description: 'Crisp fermented lentil crepe roasted in pure cow ghee with spiced potato masala and 3 chutneys.',
      priceInr: 149,
      discountPriceInr: 129,
      imageUrl: '/src/assets/images/restaurant_chai_street_1797004634932.jpg',
      isVeg: true,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: 'Single Dosa', deltaInr: 0 },
        { name: 'Dosa + Kulhad Chai Combo', deltaInr: 35 },
      ]),
      addonsJson: JSON.stringify([{ name: 'Extra Sambar Cup', priceInr: 20 }]),
      prepMinutes: 14,
    },
    {
      restaurantId: dakshin.id,
      categoryName: 'Dosa & Chai',
      name: 'Adrak Elaichi Kulhad Chai Flask (4 Cups)',
      description: 'Freshly brewed Assam tea simmered with crushed ginger and green cardamom in insulated flask.',
      priceInr: 139,
      imageUrl: '/src/assets/images/restaurant_chai_street_1797004634932.jpg',
      isVeg: true,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: '4 Cups Flask', deltaInr: 0 },
        { name: '8 Cups Office Flask', deltaInr: 110 },
      ]),
      addonsJson: JSON.stringify([{ name: 'Bun Maska Pair', priceInr: 45 }]),
      prepMinutes: 10,
    },
    {
      restaurantId: zaika.id,
      categoryName: 'Paneer & Curries',
      name: 'Signature Paneer Makhani & Laccha Paratha',
      description: 'Velvety tomato-cashew gravy with soft malai paneer, slow-cooked dal makhani, and 2 flaky parathas.',
      priceInr: 279,
      discountPriceInr: 249,
      imageUrl: '/src/assets/images/dish_signature_thali_1797004637493.jpg',
      isVeg: true,
      isPopular: true,
      variantsJson: JSON.stringify([
        { name: 'Executive Meal', deltaInr: 0 },
        { name: 'Deluxe Combo + Jeera Rice', deltaInr: 70 },
      ]),
      addonsJson: JSON.stringify([
        { name: 'Extra Butter Laccha Paratha', priceInr: 45 },
        { name: 'Gulab Jamun (2 pcs)', priceInr: 50 },
      ]),
      prepMinutes: 22,
    },
  ]);

  // 6. Active Restaurant Subscriptions & Payment Records
  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 86400000);
  const in35Days = new Date(now.getTime() + 35 * 86400000);
  const in365Days = new Date(now.getTime() + 365 * 86400000);
  const expired2DaysAgo = new Date(now.getTime() - 2 * 86400000);
  const graceIn3Days = new Date(now.getTime() + 3 * 86400000);

  const subs = await db
    .insert(restaurantSubscriptions)
    .values([
      {
        restaurantId: royal.id,
        planId: plans[1].id,
        status: 'active',
        paymentStatus: 'paid',
        startDate: now,
        expiryDate: in365Days,
        graceEndDate: in365Days,
        amountInr: 9999,
      },
      {
        restaurantId: saffron.id,
        planId: plans[0].id,
        status: 'active',
        paymentStatus: 'paid',
        startDate: now,
        expiryDate: in30Days,
        graceEndDate: in35Days,
        amountInr: 999,
      },
      {
        restaurantId: crust.id,
        planId: plans[0].id,
        status: 'grace_period',
        paymentStatus: 'overdue',
        startDate: new Date(now.getTime() - 32 * 86400000),
        expiryDate: expired2DaysAgo,
        graceEndDate: graceIn3Days,
        amountInr: 999,
      },
      {
        restaurantId: dakshin.id,
        planId: plans[1].id,
        status: 'active',
        paymentStatus: 'paid',
        startDate: now,
        expiryDate: in365Days,
        graceEndDate: in365Days,
        amountInr: 9999,
      },
      {
        restaurantId: zaika.id,
        planId: plans[0].id,
        status: 'active',
        paymentStatus: 'paid',
        startDate: now,
        expiryDate: in30Days,
        graceEndDate: in35Days,
        amountInr: 999,
      },
    ])
    .returning();

  await db.insert(subscriptionPayments).values([
    {
      subscriptionId: subs[0].id,
      restaurantId: royal.id,
      amountInr: 9999,
      paymentMethod: 'upi',
      paymentStatus: 'paid',
      receiptNumber: 'TAQ-SUB-2026-001',
      notes: 'Annual Growth Plan verified',
      paidAt: now,
    },
    {
      subscriptionId: subs[1].id,
      restaurantId: saffron.id,
      amountInr: 999,
      paymentMethod: 'razorpay',
      paymentStatus: 'paid',
      receiptNumber: 'TAQ-SUB-2026-002',
      notes: 'Monthly Starter Plan',
      paidAt: now,
    },
    {
      subscriptionId: subs[2].id,
      restaurantId: crust.id,
      amountInr: 999,
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      receiptNumber: 'TAQ-SUB-2026-003',
      notes: 'Renewal invoice awaiting settlement',
    },
  ]);

  // 7. Approved Delivery Partners in Himatnagar
  await db.insert(deliveryPartners).values([
    {
      fullName: 'Karan Patel',
      mobile: '+91 98791 22011',
      email: 'karan.fleet@taqvion.in',
      address: 'Motipura, Himatnagar',
      vehicleType: 'Two-Wheeler',
      vehicleNumber: 'GJ-09-DK-4812',
      licenseNumber: 'GJ0920190048122',
      emergencyContact: '+91 98791 00112',
      bankAccountMask: 'HDFC **** 4412',
      zoneName: 'Himatnagar Central',
      isOnline: true,
      isApproved: true,
      approvalStatus: 'approved',
      currentLat: 23.5945,
      currentLng: 72.9642,
      totalDeliveries: 142,
      rating: 4.9,
    },
    {
      fullName: 'Imran Mansuri',
      mobile: '+91 98791 22045',
      email: 'imran.fleet@taqvion.in',
      address: 'Sahakari Jin, Himatnagar',
      vehicleType: 'EV Scooter',
      vehicleNumber: 'GJ-09-EV-9021',
      licenseNumber: 'GJ0920210099114',
      emergencyContact: '+91 98791 00445',
      bankAccountMask: 'SBI **** 8831',
      zoneName: 'Motipura & NH-48 Corridor',
      isOnline: true,
      isApproved: true,
      approvalStatus: 'approved',
      currentLat: 23.5992,
      currentLng: 72.9598,
      totalDeliveries: 98,
      rating: 4.8,
    },
  ]);

  // 8. Coupons & Banners & Settings
  await db
    .insert(coupons)
    .values([
      {
        code: 'TAQVION50',
        title: 'Flat ₹50 Off on Orders ₹249+',
        description: 'Valid across all Himatnagar & Sabarkantha partner restaurants.',
        discountType: 'flat',
        discountValue: 50,
        minOrderInr: 249,
        maxDiscountInr: 50,
      },
      {
        code: 'SABAR20',
        title: '20% Off Sabarkantha Special',
        description: 'Save 20% up to ₹100 on orders above ₹299.',
        discountType: 'percent',
        discountValue: 20,
        minOrderInr: 299,
        maxDiscountInr: 100,
      },
      {
        code: 'FREEDEL',
        title: 'Zero Delivery Fee',
        description: 'Flat ₹25 off delivery charges on orders above ₹199.',
        discountType: 'flat',
        discountValue: 25,
        minOrderInr: 199,
        maxDiscountInr: 25,
      },
    ])
    .onConflictDoNothing();

  await db.insert(banners).values([
    {
      title: 'Zero Commission. Pure Local Flavor.',
      subtitle:
        'From Motipura Kathiyawadi thalis to saffron dum biryani, delivered hot in Himatnagar & Sabarkantha.',
      ctaText: 'Explore Restaurants',
      ctaLink: '/restaurants',
      imageUrl: '/src/assets/images/hero_taqvion_feast_1797004637114.jpg',
      placement: 'homepage',
      displayOrder: 1,
    },
    {
      title: 'Flat ₹50 Off Your Next Himatnagar Feast',
      subtitle: 'Use code TAQVION50 on orders ₹249 and above across verified kitchens.',
      ctaText: 'Claim Offer',
      ctaLink: '/offers',
      imageUrl: '/src/assets/images/dish_signature_thali_1797004637493.jpg',
      placement: 'offers',
      displayOrder: 2,
    },
  ]);

  await ensureDefaultPlatformSettings();
}
