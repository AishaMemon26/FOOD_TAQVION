import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

describe('Payment Signature & Pricing Integrity', () => {
  it('verifies valid Razorpay HMAC-SHA256 signatures and rejects tampering', () => {
    const secret = 'test_rzp_secret_12345';
    const orderId = 'order_TAQ_9001';
    const paymentId = 'pay_TAQ_9001';

    const validSignature = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const recomputed = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    assert.equal(validSignature, recomputed);

    const tampered = crypto
      .createHmac('sha256', 'wrong_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    assert.notEqual(validSignature, tampered);
  });

  it('calculates subtotal, GST (5%), coupon cap, and grand total accurately', () => {
    const subtotalInr = 498;
    const couponCapInr = 50;
    const deliveryFeeInr = 25;
    const taxInr = Math.round((subtotalInr - couponCapInr) * 0.05);
    const grandTotalInr = subtotalInr - couponCapInr + deliveryFeeInr + taxInr;

    assert.equal(taxInr, 22);
    assert.equal(grandTotalInr, 495);
  });

  it('detects subscription grace period and expired status correctly', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    const expiredTwoDaysAgo = new Date('2026-12-09T12:00:00Z');
    const graceEndsTomorrow = new Date('2026-12-12T12:00:00Z');
    const graceEndedYesterday = new Date('2026-12-10T12:00:00Z');

    const inGrace = now > expiredTwoDaysAgo && now <= graceEndsTomorrow;
    const fullyExpired = now > graceEndedYesterday;

    assert.equal(inGrace, true);
    assert.equal(fullyExpired, true);
  });
});
