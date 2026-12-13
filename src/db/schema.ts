import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. IDENTITY & ACCESS CONTROL
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('customer'), // customer | restaurant_owner | restaurant_staff | delivery_partner | admin | super_admin | founder
  avatarUrl: text('avatar_url').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  isFounderVerified: boolean('is_founder_verified').notNull().default(false),
  mfaEnrolled: boolean('mfa_enrolled').notNull().default(false),
  founderClaimedAt: timestamp('founder_claimed_at'),
  loyaltyCoins: integer('loyalty_coins').notNull().default(100),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerAddresses = pgTable('customer_addresses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull().default('Home'),
  addressLine: text('address_line').notNull(),
  landmark: text('landmark').notNull().default(''),
  city: text('city').notNull().default('Himatnagar'),
  district: text('district').notNull().default('Sabarkantha'),
  postalCode: text('postal_code').notNull().default('383001'),
  lat: doublePrecision('lat').notNull().default(23.5969),
  lng: doublePrecision('lng').notNull().default(72.963),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. CATALOG TAXONOMY & SERVICE ZONES
export const cuisines = pgTable('cuisines', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const foodCategories = pgTable('food_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const deliveryZones = pgTable('delivery_zones', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  district: text('district').notNull(),
  centerLat: doublePrecision('center_lat').notNull(),
  centerLng: doublePrecision('center_lng').notNull(),
  radiusKm: doublePrecision('radius_km').notNull().default(12),
  baseDeliveryFeeInr: integer('base_delivery_fee_inr').notNull().default(25),
  perKmFeeInr: integer('per_km_fee_inr').notNull().default(6),
  minOrderInr: integer('min_order_inr').notNull().default(99),
  isActive: boolean('is_active').notNull().default(true),
});

// 3. RESTAURANTS, APPLICATIONS & SUBSCRIPTIONS
export const restaurants = pgTable('restaurants', {
  id: serial('id').primaryKey(),
  ownerUserId: integer('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  cuisine: text('cuisine').notNull().default('Gujarati'),
  category: text('category').notNull().default('Family Dining'),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull(),
  city: text('city').notNull().default('Himatnagar'),
  district: text('district').notNull().default('Sabarkantha'),
  postalCode: text('postal_code').notNull().default('383001'),
  lat: doublePrecision('lat').notNull().default(23.5969),
  lng: doublePrecision('lng').notNull().default(72.963),
  openingHours: text('opening_hours').notNull().default('09:00 AM - 11:00 PM'),
  logoUrl: text('logo_url').notNull().default(''),
  coverImageUrl: text('cover_image_url').notNull().default(''),
  photosJson: text('photos_json').notNull().default('[]'),
  rating: doublePrecision('rating').notNull().default(4.5),
  reviewCount: integer('review_count').notNull().default(0),
  minOrderAmount: integer('min_order_amount').notNull().default(120),
  deliveryFee: integer('delivery_fee').notNull().default(25),
  avgPrepMinutes: integer('avg_prep_minutes').notNull().default(25),
  isVegOnly: boolean('is_veg_only').notNull().default(false),
  isOpen: boolean('is_open').notNull().default(true),
  isApproved: boolean('is_approved').notNull().default(false),
  status: text('status').notNull().default('pending'), // pending | approved | rejected | suspended
  deliveryMode: text('delivery_mode').notNull().default('platform'), // platform | restaurant | both
  fssaiNumber: text('fssai_number').notNull().default(''),
  gstNumber: text('gst_number').notNull().default(''),
  bankAccountMask: text('bank_account_mask').notNull().default(''),
  commissionRate: doublePrecision('commission_rate').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const restaurantApplications = pgTable('restaurant_applications', {
  id: serial('id').primaryKey(),
  applicantUserId: integer('applicant_user_id').references(() => users.id, { onDelete: 'set null' }),
  restaurantName: text('restaurant_name').notNull(),
  ownerName: text('owner_name').notNull(),
  mobile: text('mobile').notNull(),
  email: text('email').notNull(),
  address: text('address').notNull(),
  city: text('city').notNull().default('Himatnagar'),
  district: text('district').notNull().default('Sabarkantha'),
  postalCode: text('postal_code').notNull().default('383001'),
  lat: doublePrecision('lat').notNull().default(23.5969),
  lng: doublePrecision('lng').notNull().default(72.963),
  category: text('category').notNull().default('Restaurant'),
  cuisine: text('cuisine').notNull().default('Gujarati & North Indian'),
  openingHours: text('opening_hours').notNull().default('10:00 AM - 11:00 PM'),
  fssaiNumber: text('fssai_number').notNull(),
  identityDocRef: text('identity_doc_ref').notNull().default(''),
  bankAccountMask: text('bank_account_mask').notNull().default(''),
  status: text('status').notNull().default('submitted'), // draft | submitted | under_review | approved | rejected | suspended
  rejectionReason: text('rejection_reason').notNull().default(''),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | yearly | custom
  priceInr: integer('price_inr').notNull(),
  durationDays: integer('duration_days').notNull().default(30),
  gracePeriodDays: integer('grace_period_days').notNull().default(5),
  featuresJson: text('features_json').notNull().default('[]'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const restaurantSubscriptions = pgTable('restaurant_subscriptions', {
  id: serial('id').primaryKey(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  planId: integer('plan_id')
    .references(() => subscriptionPlans.id, { onDelete: 'restrict' })
    .notNull(),
  status: text('status').notNull().default('active'), // active | grace_period | expired | cancelled
  paymentStatus: text('payment_status').notNull().default('paid'), // paid | pending | unpaid | overdue | failed | refunded
  startDate: timestamp('start_date').defaultNow().notNull(),
  expiryDate: timestamp('expiry_date').notNull(),
  graceEndDate: timestamp('grace_end_date').notNull(),
  autoRenew: boolean('auto_renew').notNull().default(true),
  amountInr: integer('amount_inr').notNull(),
  reminderSentAt: timestamp('reminder_sent_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptionPayments = pgTable('subscription_payments', {
  id: serial('id').primaryKey(),
  subscriptionId: integer('subscription_id')
    .references(() => restaurantSubscriptions.id, { onDelete: 'cascade' })
    .notNull(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  amountInr: integer('amount_inr').notNull(),
  paymentMethod: text('payment_method').notNull().default('razorpay'),
  paymentStatus: text('payment_status').notNull().default('paid'), // paid | pending | failed | refunded
  razorpayOrderId: text('razorpay_order_id').notNull().default(''),
  razorpayPaymentId: text('razorpay_payment_id').notNull().default(''),
  receiptNumber: text('receipt_number').notNull(),
  verifiedByUserId: integer('verified_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes').notNull().default(''),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. MENUS
export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  categoryName: text('category_name').notNull().default('Main Course'),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  priceInr: integer('price_inr').notNull(),
  discountPriceInr: integer('discount_price_inr'),
  imageUrl: text('image_url').notNull().default(''),
  isVeg: boolean('is_veg').notNull().default(true),
  isAvailable: boolean('is_available').notNull().default(true),
  isSoldOut: boolean('is_sold_out').notNull().default(false),
  isPopular: boolean('is_popular').notNull().default(false),
  variantsJson: text('variants_json').notNull().default('[]'),
  addonsJson: text('addons_json').notNull().default('[]'),
  prepMinutes: integer('prep_minutes').notNull().default(20),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. COUPONS & ORDERS & PAYMENTS
export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  discountType: text('discount_type').notNull().default('flat'), // flat | percent
  discountValue: integer('discount_value').notNull(),
  minOrderInr: integer('min_order_inr').notNull().default(199),
  maxDiscountInr: integer('max_discount_inr').notNull().default(150),
  validUntil: timestamp('valid_until'),
  isActive: boolean('is_active').notNull().default(true),
  usageCount: integer('usage_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deliveryPartners = pgTable('delivery_partners', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  mobile: text('mobile').notNull(),
  email: text('email').notNull(),
  address: text('address').notNull().default(''),
  vehicleType: text('vehicle_type').notNull().default('Two-Wheeler'),
  vehicleNumber: text('vehicle_number').notNull(),
  licenseNumber: text('license_number').notNull(),
  emergencyContact: text('emergency_contact').notNull().default(''),
  bankAccountMask: text('bank_account_mask').notNull().default(''),
  zoneName: text('zone_name').notNull().default('Himatnagar Central'),
  isOnline: boolean('is_online').notNull().default(false),
  isApproved: boolean('is_approved').notNull().default(false),
  approvalStatus: text('approval_status').notNull().default('pending'), // pending | approved | rejected | suspended
  currentLat: doublePrecision('current_lat').notNull().default(23.5969),
  currentLng: doublePrecision('current_lng').notNull().default(72.963),
  lastLocationAt: timestamp('last_location_at'),
  totalDeliveries: integer('total_deliveries').notNull().default(0),
  rating: doublePrecision('rating').notNull().default(4.8),
  rejectedOrderIdsJson: text('rejected_order_ids_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  customerUserId: integer('customer_user_id')
    .references(() => users.id, { onDelete: 'restrict' })
    .notNull(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'restrict' })
    .notNull(),
  deliveryPartnerId: integer('delivery_partner_id').references(() => deliveryPartners.id, {
    onDelete: 'set null',
  }),
  status: text('status').notNull().default('order_placed'),
  paymentMethod: text('payment_method').notNull().default('cod'), // cod | upi | card | netbanking | razorpay
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | failed | cod_due | cod_collected | refund_processing | refunded
  subtotalInr: integer('subtotal_inr').notNull(),
  deliveryFeeInr: integer('delivery_fee_inr').notNull().default(25),
  taxInr: integer('tax_inr').notNull().default(0),
  discountInr: integer('discount_inr').notNull().default(0),
  coinsRedeemedInr: integer('coins_redeemed_inr').notNull().default(0),
  coinsEarned: integer('coins_earned').notNull().default(0),
  grandTotalInr: integer('grand_total_inr').notNull(),
  couponCode: text('coupon_code').notNull().default(''),
  scheduledFor: text('scheduled_for').notNull().default('ASAP'),
  upiReference: text('upi_reference').notNull().default(''),
  deliveryAddressText: text('delivery_address_text').notNull(),
  deliveryLat: doublePrecision('delivery_lat').notNull().default(23.5969),
  deliveryLng: doublePrecision('delivery_lng').notNull().default(72.963),
  contactPhone: text('contact_phone').notNull(),
  specialInstructions: text('special_instructions').notNull().default(''),
  deliveryOtp: text('delivery_otp').notNull(),
  estimatedMinutes: integer('estimated_minutes').notNull().default(35),
  prepMinutes: integer('prep_minutes').notNull().default(20),
  cancellationReason: text('cancellation_reason').notNull().default(''),
  deliveredAt: timestamp('delivered_at'),
  assignmentExpiresAt: timestamp('assignment_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  menuItemId: integer('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
  itemName: text('item_name').notNull(),
  unitPriceInr: integer('unit_price_inr').notNull(),
  quantity: integer('quantity').notNull(),
  variantName: text('variant_name').notNull().default(''),
  addonsText: text('addons_text').notNull().default(''),
  specialNotes: text('special_notes').notNull().default(''),
  lineTotalInr: integer('line_total_inr').notNull(),
});

export const orderStatusHistory = pgTable('order_status_history', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  fromStatus: text('from_status').notNull().default(''),
  toStatus: text('to_status').notNull(),
  changedByUserId: integer('changed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorRole: text('actor_role').notNull().default('system'),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'restrict' })
    .notNull(),
  amountInr: integer('amount_inr').notNull(),
  currency: text('currency').notNull().default('INR'),
  gateway: text('gateway').notNull().default('cod'), // razorpay | cod
  method: text('method').notNull().default('cod'), // upi | card | netbanking | cod
  status: text('status').notNull().default('created'), // created | authorized | captured | failed | cod_due | cod_collected | refunded
  razorpayOrderId: text('razorpay_order_id').notNull().default(''),
  razorpayPaymentId: text('razorpay_payment_id').notNull().default(''),
  razorpaySignature: text('razorpay_signature').notNull().default(''),
  codCollectedByPartnerId: integer('cod_collected_by_partner_id').references(() => deliveryPartners.id, {
    onDelete: 'set null',
  }),
  codReconciled: boolean('cod_reconciled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const paymentWebhookEvents = pgTable('payment_webhook_events', {
  id: serial('id').primaryKey(),
  eventId: text('event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  payloadJson: text('payload_json').notNull(),
  signatureValid: boolean('signature_valid').notNull().default(false),
  processed: boolean('processed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  requestedByUserId: integer('requested_by_user_id')
    .references(() => users.id, { onDelete: 'restrict' })
    .notNull(),
  amountInr: integer('amount_inr').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('requested'), // requested | processing | refunded | rejected
  processedByUserId: integer('processed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  razorpayRefundId: text('razorpay_refund_id').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. DELIVERY TRACKING & EARNINGS
export const deliveryLocations = pgTable('delivery_locations', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  deliveryPartnerId: integer('delivery_partner_id')
    .references(() => deliveryPartners.id, { onDelete: 'cascade' })
    .notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  heading: doublePrecision('heading').notNull().default(0),
  speedKmh: doublePrecision('speed_kmh').notNull().default(0),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const deliveryEarnings = pgTable('delivery_earnings', {
  id: serial('id').primaryKey(),
  deliveryPartnerId: integer('delivery_partner_id')
    .references(() => deliveryPartners.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  basePayInr: integer('base_pay_inr').notNull().default(30),
  distanceBonusInr: integer('distance_bonus_inr').notNull().default(10),
  incentiveInr: integer('incentive_inr').notNull().default(5),
  totalInr: integer('total_inr').notNull().default(45),
  payoutStatus: text('payout_status').notNull().default('pending'), // pending | paid
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. CUSTOMER ENGAGEMENT, SUPPORT, NOTIFICATIONS & GOVERNANCE
export const favorites = pgTable('favorites', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  customerUserId: integer('customer_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull().default(''),
  restaurantReply: text('restaurant_reply').notNull().default(''),
  isFlagged: boolean('is_flagged').notNull().default(false),
  flagReason: text('flag_reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('Order Issue'),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'), // open | in_progress | resolved | closed
  adminReply: text('admin_reply').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetRole: text('target_role').notNull().default('customer'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull().default('order'),
  referenceId: text('reference_id').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const banners = pgTable('banners', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  ctaText: text('cta_text').notNull().default('Order Now'),
  ctaLink: text('cta_link').notNull().default('/restaurants'),
  imageUrl: text('image_url').notNull().default(''),
  placement: text('placement').notNull().default('homepage'),
  isActive: boolean('is_active').notNull().default(true),
  displayOrder: integer('display_order').notNull().default(0),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull().default(''),
  actorRole: text('actor_role').notNull().default('system'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
