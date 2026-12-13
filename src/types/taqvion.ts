export type UserRole =
  | 'customer'
  | 'restaurant_owner'
  | 'restaurant_staff'
  | 'delivery_partner'
  | 'admin'
  | 'super_admin'
  | 'founder';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  avatarUrl: string;
  isActive: boolean;
  isFounderVerified?: boolean;
  mfaEnrolled?: boolean;
  founderClaimedAt?: string | null;
  loyaltyCoins?: number;
}

export interface CustomerAddress {
  id: number;
  userId: number;
  label: string;
  addressLine: string;
  landmark: string;
  city: string;
  district: string;
  postalCode: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface Restaurant {
  id: number;
  ownerUserId: number | null;
  name: string;
  slug: string;
  description: string;
  cuisine: string;
  category: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  district: string;
  postalCode: string;
  lat: number;
  lng: number;
  openingHours: string;
  logoUrl: string;
  coverImageUrl: string;
  photosJson?: string;
  rating: number;
  reviewCount: number;
  minOrderAmount: number;
  deliveryFee: number;
  avgPrepMinutes: number;
  isVegOnly: boolean;
  isOpen: boolean;
  isApproved: boolean;
  status: string;
  deliveryMode: string;
  fssaiNumber: string;
  gstNumber?: string;
  bankAccountMask?: string;
  commissionRate: number;
  subscriptionStatus?: string;
}

export interface MenuVariant {
  name: string;
  deltaInr: number;
}

export interface MenuAddon {
  name: string;
  priceInr: number;
}

export interface MenuItem {
  id: number;
  restaurantId: number;
  categoryName: string;
  name: string;
  description: string;
  priceInr: number;
  discountPriceInr: number | null;
  imageUrl: string;
  isVeg: boolean;
  isAvailable: boolean;
  isSoldOut: boolean;
  isPopular: boolean;
  variantsJson: string;
  addonsJson: string;
  prepMinutes: number;
}

export interface CartItem {
  cartLineId: string;
  menuItemId: number;
  restaurantId: number;
  restaurantName: string;
  name: string;
  basePriceInr: number;
  variantName: string;
  variantDeltaInr: number;
  addons: MenuAddon[];
  quantity: number;
  specialNotes: string;
  isVeg: boolean;
  imageUrl: string;
}

export interface Coupon {
  id: number;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrderInr: number;
  maxDiscountInr: number;
}

export interface DeliveryZone {
  id: number;
  name: string;
  city: string;
  district: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  baseDeliveryFeeInr: number;
  perKmFeeInr: number;
  minOrderInr: number;
  isActive: boolean;
}

export interface OrderItem {
  id: number;
  orderId: number;
  menuItemId: number | null;
  itemName: string;
  unitPriceInr: number;
  quantity: number;
  variantName: string;
  addonsText: string;
  specialNotes: string;
  lineTotalInr: number;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  customerUserId: number;
  restaurantId: number;
  deliveryPartnerId: number | null;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  discountInr: number;
  coinsRedeemedInr?: number;
  coinsEarned?: number;
  grandTotalInr: number;
  couponCode: string;
  scheduledFor?: string;
  upiReference?: string;
  deliveryAddressText: string;
  deliveryLat: number;
  deliveryLng: number;
  contactPhone: string;
  specialInstructions: string;
  deliveryOtp: string;
  estimatedMinutes: number;
  prepMinutes: number;
  cancellationReason: string;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  restaurantName?: string;
  restaurantSlug?: string;
  restaurantAddress?: string;
  restaurantLat?: number;
  restaurantLng?: number;
  restaurantPhone?: string;
  items?: OrderItem[];
}

export interface NotificationRecord {
  id: number;
  title: string;
  body: string;
  type: string;
  referenceId: string;
  isRead: boolean;
  createdAt: string;
}

export interface SubscriptionPlan {
  id: number;
  name: string;
  billingCycle: string;
  priceInr: number;
  durationDays: number;
  gracePeriodDays: number;
  featuresJson: string;
}
