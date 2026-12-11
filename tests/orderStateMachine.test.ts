import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDER_STATUSES,
  canTransitionOrder,
  generateDeliveryOtp,
  generateOrderNumber,
} from '../src/server/orderStateMachine.ts';

describe('Order State Machine', () => {
  it('supports all 11 required order lifecycle statuses', () => {
    assert.equal(ORDER_STATUSES.length, 11);
    assert.ok(ORDER_STATUSES.includes('order_placed'));
    assert.ok(ORDER_STATUSES.includes('delivered'));
    assert.ok(ORDER_STATUSES.includes('refunded'));
  });

  it('allows valid forward lifecycle transitions', () => {
    assert.equal(canTransitionOrder('order_placed', 'restaurant_accepted'), true);
    assert.equal(canTransitionOrder('restaurant_accepted', 'preparing'), true);
    assert.equal(canTransitionOrder('preparing', 'ready_for_pickup'), true);
    assert.equal(canTransitionOrder('ready_for_pickup', 'delivery_partner_assigned'), true);
    assert.equal(canTransitionOrder('delivery_partner_assigned', 'picked_up'), true);
    assert.equal(canTransitionOrder('picked_up', 'on_the_way'), true);
    assert.equal(canTransitionOrder('on_the_way', 'delivered'), true);
  });

  it('blocks invalid backward or unauthorized jumps', () => {
    assert.equal(canTransitionOrder('order_placed', 'delivered'), false);
    assert.equal(canTransitionOrder('delivered', 'cancelled'), false);
    assert.equal(canTransitionOrder('refunded', 'preparing'), false);
    assert.equal(canTransitionOrder('cancelled', 'picked_up'), false);
  });

  it('generates valid 4-digit OTPs and TAQ order numbers', () => {
    const otp = generateDeliveryOtp();
    assert.match(otp, /^\d{4}$/);
    const orderNum = generateOrderNumber();
    assert.match(orderNum, /^TAQ-\d{8}$/);
  });
});
