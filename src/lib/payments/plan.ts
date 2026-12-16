import {
  evaluateVerification,
  outcomeToGiftStatus,
  outcomeToProviderStatus,
  type PaystackTransactionData,
  type VerificationOutcome,
} from "@/lib/paystack/verify";
import { allowedFromStatuses, canTransition, type GiftStatus } from "./status";

export interface StoredPaymentRecord {
  reference: string;
  expected_amount_kobo: number;
  expected_currency: string;
  expected_subaccount: string | null;
}

export interface SyncPlan {
  outcome: VerificationOutcome;
  record: {
    status: "success" | "failed" | "abandoned" | "pending" | "reversed";
    provider_transaction_id: string | null;
    paid_amount_kobo: number | null;
    paid_currency: string | null;
    fees_kobo: number | null;
    channel: string | null;
    gateway_response: string | null;
    needs_review: boolean;
    failure_reason: string | null;
    verified: boolean;
  };
  /** null when the gift should not change (still pending, or already final). */
  gift: { to: GiftStatus; onlyFrom: GiftStatus[]; reason: string } | null;
}

/** Pure decision step for a Paystack verification. Applied by syncPaystackPayment(). */
export function planPaymentSync(
  record: StoredPaymentRecord,
  currentGiftStatus: GiftStatus,
  data: PaystackTransactionData | null,
): SyncPlan {
  const outcome = evaluateVerification(
    {
      reference: record.reference,
      amountKobo: Number(record.expected_amount_kobo),
      currency: record.expected_currency,
      subaccountCode: record.expected_subaccount,
    },
    data,
  );
  const to = outcomeToGiftStatus(outcome);
  const reason =
    outcome.kind === "verified" ? "Verified with Paystack" : "reason" in outcome ? outcome.reason : "Awaiting payment";

  return {
    outcome,
    record: {
      status: outcomeToProviderStatus(outcome, data?.status),
      provider_transaction_id: data?.id != null ? String(data.id) : null,
      paid_amount_kobo: typeof data?.amount === "number" ? data.amount : null,
      paid_currency: data?.currency ?? null,
      fees_kobo: typeof data?.fees === "number" ? data.fees : null,
      channel: data?.channel ?? null,
      gateway_response: data?.gateway_response ?? null,
      needs_review: outcome.kind === "mismatch",
      failure_reason: outcome.kind === "verified" || outcome.kind === "pending" ? null : reason,
      verified: outcome.kind === "verified",
    },
    gift: to && to !== currentGiftStatus && canTransition(currentGiftStatus, to)
      ? { to, onlyFrom: allowedFromStatuses(to), reason }
      : null,
  };
}
