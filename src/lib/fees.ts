/**
 * LittleSomething pricing
 * -----------------------
 * The visitor pays exactly the gift amount — nothing is added on top.
 * The creator receives (100 - PLATFORM_FEE_PERCENT)% of every gift (90% by default).
 * LittleSomething receives PLATFORM_FEE_PERCENT% (10% by default) and pays
 * Paystack's processing fee out of that share (`bearer: "account"`).
 *
 * Paystack Nigeria local pricing (checked December 2026): 1.5% + ₦100, the ₦100
 * waived under ₦2,500, capped at ₦2,000. International cards: 3.9% + ₦100.
 */
export const DEFAULT_PLATFORM_FEE_PERCENT = 10;
export const MAX_PLATFORM_FEE_PERCENT = 30;

export const PAYSTACK_LOCAL_PERCENT = 0.015;
export const PAYSTACK_FLAT_FEE_KOBO = 100_00;
export const PAYSTACK_FLAT_FEE_THRESHOLD_KOBO = 2_500_00;
export const PAYSTACK_FEE_CAP_KOBO = 2_000_00;

export function estimatePaystackLocalFeeKobo(amountKobo: number): number {
  const percent = Math.ceil(amountKobo * PAYSTACK_LOCAL_PERCENT);
  const flat = amountKobo >= PAYSTACK_FLAT_FEE_THRESHOLD_KOBO ? PAYSTACK_FLAT_FEE_KOBO : 0;
  return Math.min(percent + flat, PAYSTACK_FEE_CAP_KOBO);
}

export function normalisePercent(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number.parseFloat(String(raw ?? ""));
  if (!Number.isFinite(n) || n < 0 || n > MAX_PLATFORM_FEE_PERCENT) return DEFAULT_PLATFORM_FEE_PERCENT;
  return Math.round(n * 100) / 100;
}

/** LittleSomething's share in kobo. Rounded down so the creator never loses a kobo to rounding. */
export function platformFeeKobo(amountKobo: number, percent: number): number {
  return Math.floor((amountKobo * Math.round(percent * 100)) / 10_000);
}

/**
 * Who pays Paystack's processing fee.
 *  - LittleSomething takes a cut (e.g. 10%): LittleSomething pays it from that cut ("account").
 *  - Free mode (0%): LittleSomething receives nothing, so the creator's share pays it ("subaccount").
 */
export type FeeBearer = "account" | "subaccount";
export function feeBearerFor(percent: number): FeeBearer {
  return percent > 0 ? "account" : "subaccount";
}

export interface SplitBreakdown {
  visitorPaysKobo: number;
  creatorReceivesKobo: number;
  platformFeeKobo: number;
  /** Paystack's fee, paid by LittleSomething out of its share (estimate for Nigerian cards). */
  estimatedPaystackFeeKobo: number;
  estimatedPlatformNetKobo: number;
  percent: number;
  bearer: FeeBearer;
}

export function splitBreakdown(amountKobo: number, percent = DEFAULT_PLATFORM_FEE_PERCENT): SplitBreakdown {
  const fee = platformFeeKobo(amountKobo, percent);
  const paystack = estimatePaystackLocalFeeKobo(amountKobo);
  const bearer = feeBearerFor(percent);
  return {
    visitorPaysKobo: amountKobo,
    // Free mode: the creator's share is the gift minus Paystack's fee (estimate).
    creatorReceivesKobo: bearer === "account" ? amountKobo - fee : amountKobo - paystack,
    platformFeeKobo: fee,
    estimatedPaystackFeeKobo: paystack,
    estimatedPlatformNetKobo: bearer === "account" ? fee - paystack : 0,
    percent,
    bearer,
  };
}
