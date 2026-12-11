export const ORDER_STATUSES = [
  'order_placed',
  'restaurant_accepted',
  'preparing',
  'ready_for_pickup',
  'delivery_partner_assigned',
  'picked_up',
  'on_the_way',
  'delivered',
  'cancelled',
  'refund_processing',
  'refunded',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  order_placed: 'Order Placed',
  restaurant_accepted: 'Restaurant Accepted',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for Pickup',
  delivery_partner_assigned: 'Delivery Partner Assigned',
  picked_up: 'Picked Up',
  on_the_way: 'On the Way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refund_processing: 'Refund Processing',
  refunded: 'Refunded',
};

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  order_placed: ['restaurant_accepted', 'cancelled'],
  restaurant_accepted: ['preparing', 'cancelled'],
  preparing: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['delivery_partner_assigned', 'picked_up', 'cancelled'],
  delivery_partner_assigned: ['picked_up', 'cancelled'],
  picked_up: ['on_the_way', 'delivered'],
  on_the_way: ['delivered', 'cancelled'],
  delivered: ['refund_processing'],
  cancelled: ['refund_processing'],
  refund_processing: ['refunded'],
  refunded: [],
};

export function canTransitionOrder(from: string, to: string): boolean {
  if (!(from in VALID_TRANSITIONS)) return false;
  return VALID_TRANSITIONS[from as OrderStatus].includes(to as OrderStatus);
}

export function generateDeliveryOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function generateOrderNumber(): string {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(10 + Math.random() * 89);
  return `TAQ-${ts}${rand}`;
}
