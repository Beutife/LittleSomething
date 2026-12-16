import type { GiftStatus } from "@/lib/payments/status";

/** Subset of Paystack's GET /transaction/verify/:reference `data` object. */
export interface PaystackTransactionData {
  id?: number | string;
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  channel?: string;
  fees?: number | null;
  gateway_response?: string | null;
  paid_at?: string | null;
  subaccount?: { subaccount_code?: string | null } | null;
}

export interface ExpectedPayment {
  reference: string;
  amountKobo: number;
  currency: string;
  /** Required for split payments; the money must route to this subaccount. */
  subaccountCode: string | null;
}

export type VerificationOutcome =
  | { kind: "verified" }
  | { kind: "pending" }
  | { kind: "failed"; reason: string }
  | { kind: "abandoned"; reason: string }
  | { kind: "mismatch"; reason: string };

/**
 * Decide what a Paystack verification response means for our gift.
 * A transaction is only "verified" when Paystack says success AND the
 * reference, amount, currency and recipient all match what we stored.
 */
export function evaluateVerification(
  expected: ExpectedPayment,
  data: PaystackTransactionData | null | undefined,
): VerificationOutcome {
  if (!data || typeof data !== "object") return { kind: "pending" };
  const status = String(data.status ?? "").toLowerCase();

  if (status === "success") {
    if (data.reference !== expected.reference) {
      return { kind: "mismatch", reason: "Reference does not match" };
    }
    if (typeof data.amount !== "number" || !Number.isInteger(data.amount) || data.amount !== expected.amountKobo) {
      return { kind: "mismatch", reason: `Amount mismatch: expected ${expected.amountKobo}, got ${String(data.amount)}` };
    }
    if (String(data.currency ?? "").toUpperCase() !== expected.currency.toUpperCase()) {
      return { kind: "mismatch", reason: `Currency mismatch: expected ${expected.currency}, got ${String(data.currency)}` };
    }
    if (expected.subaccountCode) {
      const got = data.subaccount?.subaccount_code ?? null;
      if (got !== expected.subaccountCode) {
        return { kind: "mismatch", reason: "Recipient subaccount does not match" };
      }
    }
    return { kind: "verified" };
  }

  if (status === "failed" || status === "reversed") {
    return { kind: "failed", reason: data.gateway_response || `Paystack status: ${status}` };
  }
  if (status === "abandoned") {
    return { kind: "abandoned", reason: "Payment was not completed" };
  }
  // ongoing, pending, processing, queued, or anything unknown: keep waiting
  return { kind: "pending" };
}

export function outcomeToGiftStatus(outcome: VerificationOutcome): GiftStatus | null {
  switch (outcome.kind) {
    case "verified":
      return "verified";
    case "failed":
    case "mismatch":
      return "failed";
    case "abandoned":
      return "abandoned";
    case "pending":
      return null;
  }
}

export function outcomeToProviderStatus(
  outcome: VerificationOutcome,
  rawStatus: string | undefined,
): "success" | "failed" | "abandoned" | "pending" | "reversed" {
  const s = (rawStatus ?? "").toLowerCase();
  if (s === "reversed") return "reversed";
  if (outcome.kind === "verified" || (outcome.kind === "mismatch" && s === "success")) return "success";
  if (outcome.kind === "failed") return "failed";
  if (outcome.kind === "abandoned") return "abandoned";
  return "pending";
}
