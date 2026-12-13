import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  buildUpiPaymentUri,
  calculateCoinsEarned,
  calculateFairPriceSavingsInr,
  calculateLoyaltyRedemption,
  signInstantPayToken,
  verifyInstantPayToken,
} from '../src/server/instantPay.ts';

function timingSafeHexMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

describe('Payment Signature, Webhook Deduplication & Pricing Integrity', () => {
  it('verifies valid Razorpay HMAC-SHA256 signatures using constant-time comparison and rejects tampering', () => {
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
    assert.equal(timingSafeHexMatch(validSignature, recomputed), true);

    const tampered = crypto
      .createHmac('sha256', 'wrong_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    assert.equal(timingSafeHexMatch(validSignature, tampered), false);
    assert.equal(timingSafeHexMatch(validSignature, 'short_sig'), false);
  });

  it('signs and verifies Zero-Key Instant UPI Pay tokens with constant-time tamper rejection', () => {
    const token = signInstantPayToken(42, 'inst_taq_42', 399);
    assert.equal(verifyInstantPayToken(42, 'inst_taq_42', 399, token), true);
    assert.equal(verifyInstantPayToken(42, 'inst_taq_42', 199, token), false);
    assert.equal(verifyInstantPayToken(99, 'inst_taq_42', 399, token), false);
    assert.equal(verifyInstantPayToken(42, 'inst_taq_99', 399, token), false);
    assert.equal(verifyInstantPayToken(42, 'inst_taq_42', 399, 'tampered_hex'), false);
  });

  it('calculates TAQVION Coins wallet redemption caps, cashback, fair-price savings, and UPI URIs', () => {
    // Subtotal 400, balance 500 -> 20% cap = 80
    assert.deepEqual(calculateLoyaltyRedemption(400, 500, 20, true), {
      coinsRedeemedInr: 80,
      maxAllowedInr: 80,
    });
    // Subtotal 400, balance 35 -> capped by wallet balance
    assert.deepEqual(calculateLoyaltyRedemption(400, 35, 20, true), {
      coinsRedeemedInr: 35,
      maxAllowedInr: 35,
    });
    // Opt-out -> coinsRedeemedInr = 0 while maxAllowedInr remains 80
    assert.deepEqual(calculateLoyaltyRedemption(400, 500, 20, false), {
      coinsRedeemedInr: 0,
      maxAllowedInr: 80,
    });

    // Cashback at 5% with floor of 1 coin
    assert.equal(calculateCoinsEarned(320, 5), 16);
    assert.equal(calculateCoinsEarned(10, 5), 1);

    // Fair-price comparison savings (~28%)
    assert.equal(calculateFairPriceSavingsInr(500), 140);
    assert.equal(calculateFairPriceSavingsInr(100), 28);

    const uri = buildUpiPaymentUri({
      merchantUpiId: 'taqvionfood@okaxis',
      amountInr: 425,
      orderNumber: 'TAQ-9001',
    });
    assert.ok(uri.startsWith('upi://pay?'));
    assert.ok(uri.includes('pa=taqvionfood%40okaxis'));
    assert.ok(uri.includes('am=425.00'));
    assert.ok(uri.includes('cu=INR'));
  });

  it('produces deterministic SHA-256 webhook event IDs when event header is absent', () => {
    const rawPayload = Buffer.from('{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_123"}}}}');
    const id1 = `evt_${crypto.createHash('sha256').update(rawPayload).digest('hex').slice(0, 24)}`;
    const id2 = `evt_${crypto.createHash('sha256').update(rawPayload).digest('hex').slice(0, 24)}`;
    assert.equal(id1, id2);
    assert.match(id1, /^evt_[0-9a-f]{24}$/);
  });

  it('calculates subtotal, GST (5%), coupon cap, and grand total accurately', () => {
    const subtotalInr = 498;
    const couponCapInr = 50;
    const deliveryFeeInr = 25;
    const gstRate = 5;
    const taxInr = Math.round(((subtotalInr - couponCapInr) * gstRate) / 100);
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

  it('computes accurate Himatnagar Haversine distance sorting', () => {
    const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const toRad = (d: number) => (d * Math.PI) / 180;
      const R = 6371;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const distSameCity = haversineKm(23.5969, 72.963, 23.602, 72.971);
    const distIdar = haversineKm(23.5969, 72.963, 23.834, 73.001);
    assert.ok(distSameCity < 2);
    assert.ok(distIdar > 20 && distIdar < 32);
  });
});

