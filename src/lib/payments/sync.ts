import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { verifyTransaction } from "@/lib/paystack/client";
import { planPaymentSync } from "./plan";
import type { GiftStatus } from "./status";

export type SyncResult =
  | { ok: true; giftStatus: GiftStatus; username: string | null }
  | { ok: false; error: "not_found" | "provider_error" };

/**
 * Ask Paystack (server-to-server) for the truth about a reference and apply it.
 * Safe to call any number of times: updates are conditional on the current
 * status, so duplicate webhooks and callback reloads are idempotent.
 */
export async function syncPaystackPayment(reference: string): Promise<SyncResult> {
  const db = createServiceClient();
  const { data: rec } = await db
    .from("payment_records")
    .select("id, reference, expected_amount_kobo, expected_currency, expected_subaccount, gift_id")
    .eq("reference", reference)
    .maybeSingle();
  if (!rec) return { ok: false, error: "not_found" };

  const { data: giftRow } = await db.from("gifts").select("id, status, recipient_id").eq("id", rec.gift_id).maybeSingle();
  if (!giftRow) return { ok: false, error: "not_found" };
  const gift = giftRow as { id: string; status: GiftStatus; recipient_id: string };
  const { data: owner } = await db.from("profiles").select("username").eq("id", gift.recipient_id).maybeSingle();
  const username = (owner?.username as string | null | undefined) ?? null;

  if (gift.status === "verified") return { ok: true, giftStatus: gift.status, username };

  let data;
  try {
    data = await verifyTransaction(reference);
  } catch (e) {
    console.error("paystack verify failed", reference, (e as Error).message);
    return { ok: false, error: "provider_error" };
  }

  const plan = planPaymentSync(rec, gift.status, data);

  await db
    .from("payment_records")
    .update({
      status: plan.record.status,
      provider_transaction_id: plan.record.provider_transaction_id,
      paid_amount_kobo: plan.record.paid_amount_kobo,
      paid_currency: plan.record.paid_currency,
      fees_kobo: plan.record.fees_kobo,
      channel: plan.record.channel,
      gateway_response: plan.record.gateway_response,
      needs_review: plan.record.needs_review,
      failure_reason: plan.record.failure_reason,
      ...(plan.record.verified ? { verified_at: new Date().toISOString() } : {}),
    })
    .eq("id", rec.id);

  if (!plan.gift) return { ok: true, giftStatus: gift.status, username };

  // Conditional update: only moves the gift if it is still in an allowed state.
  const { data: updated } = await db
    .from("gifts")
    .update({ status: plan.gift.to, status_reason: plan.gift.reason })
    .eq("id", gift.id)
    .in("status", plan.gift.onlyFrom)
    .select("status")
    .maybeSingle();

  if (updated) return { ok: true, giftStatus: updated.status as GiftStatus, username };
  const { data: fresh } = await db.from("gifts").select("status").eq("id", gift.id).single();
  return { ok: true, giftStatus: (fresh?.status ?? gift.status) as GiftStatus, username };
}
