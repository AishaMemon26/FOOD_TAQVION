import crypto from 'crypto';

// Ephemeral fallback ensures local/test runs work without hardcoded static secrets in source.
// In Cloud Run / production, SQL_PASSWORD or INSTANT_PAY_SECRET stabilizes across restarts.
const EPHEMERAL_BOOT_KEY = crypto.randomBytes(32).toString('hex');

function getInstantPaySecret(): string {
  return (
    process.env['INSTANT_PAY_SECRET'] ||
    process.env['RAZORPAY_KEY_SECRET'] ||
    process.env['SQL_PASSWORD'] ||
    EPHEMERAL_BOOT_KEY
  );
}

export function safeTimingEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function signInstantPayToken(
  orderId: number,
  razorpayOrderId: string,
  grandTotalInr: number,
): string {
  return crypto
    .createHmac('sha256', getInstantPaySecret())
    .update(`taqvion-instant|${orderId}|${razorpayOrderId}|${grandTotalInr}`)
    .digest('hex');
}

export function verifyInstantPayToken(
  orderId: number,
  razorpayOrderId: string,
  grandTotalInr: number,
  token: string,
): boolean {
  if (!token) return false;
  const expected = signInstantPayToken(orderId, razorpayOrderId, grandTotalInr);
  return safeTimingEqualHex(expected, token.trim());
}

export function calculateLoyaltyRedemption(
  subtotalAfterCouponInr: number,
  availableCoins: number,
  maxRedeemPercent: number,
  wantsRedeem: boolean,
): { coinsRedeemedInr: number; maxAllowedInr: number } {
  const safeSubtotal = Math.max(0, Math.floor(subtotalAfterCouponInr));
  const safeBalance = Math.max(0, Math.floor(availableCoins));
  const clampedPct = Math.max(0, Math.min(50, Number(maxRedeemPercent) || 20));
  const maxAllowedInr = Math.min(safeBalance, Math.floor((safeSubtotal * clampedPct) / 100));
  const coinsRedeemedInr = wantsRedeem ? Math.max(0, maxAllowedInr) : 0;
  return { coinsRedeemedInr, maxAllowedInr };
}

export function calculateCoinsEarned(
  netFoodTotalInr: number,
  cashbackPercent: number,
): number {
  const clampedPct = Math.max(0, Math.min(25, Number(cashbackPercent) || 0));
  if (netFoodTotalInr <= 0 || clampedPct <= 0) return 0;
  return Math.max(1, Math.round((netFoodTotalInr * clampedPct) / 100));
}

export function calculateFairPriceSavingsInr(
  subtotalInr: number,
  aggregatorMarkupPercent = 28,
): number {
  if (subtotalInr <= 0) return 0;
  return Math.round((subtotalInr * aggregatorMarkupPercent) / 100);
}

export function buildUpiPaymentUri(params: {
  merchantUpiId: string;
  merchantName?: string;
  amountInr: number;
  orderNumber: string;
}): string {
  const pa = encodeURIComponent(params.merchantUpiId.trim() || 'taqvionfood@upi');
  const pn = encodeURIComponent(params.merchantName || 'TAQVION FOOD');
  const am = Math.max(1, Number(params.amountInr)).toFixed(2);
  const tn = encodeURIComponent(`TAQVION ${params.orderNumber}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}
