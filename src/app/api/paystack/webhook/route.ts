import { createHash } from "node:crypto";
import { verifyPaystackSignature } from "@/lib/paystack/signature";
import { getServerEnv } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/admin";
import { syncPaystackPayment } from "@/lib/payments/sync";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Paystack webhook. Steps:
 *  1. Verify the HMAC-SHA512 signature over the RAW body.
 *  2. Record the delivery; duplicates are acknowledged and skipped.
 *  3. Never trust the payload's status: re-verify with Paystack's API and
 *     check reference, amount, currency and subaccount before confirming.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 100_000) return json({ ok: false }, 413);
  const signature = req.headers.get("x-paystack-signature");
  if (!verifyPaystackSignature(raw, signature, getServerEnv().PAYSTACK_SECRET_KEY)) {
    return json({ ok: false }, 401);
  }

  let event: { event?: string; data?: { id?: number | string; reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ ok: false }, 400);
  }
  const type = String(event.event ?? "unknown");
  const reference = typeof event.data?.reference === "string" ? event.data.reference : null;
  const eventKey = `${type}:${event.data?.id ?? ""}:${reference ?? ""}:${createHash("sha256").update(raw).digest("hex").slice(0, 16)}`;

  const db = createServiceClient();
  const { error: dupErr } = await db
    .from("webhook_events")
    .insert({ provider: "paystack", event_key: eventKey, event_type: type, reference });
  if (dupErr) {
    // 23505 = unique violation => already received; acknowledge so Paystack stops retrying
    if (dupErr.code === "23505") return json({ ok: true, duplicate: true });
    return json({ ok: false }, 500);
  }

  let result = "ignored";
  if (reference && /^LS_[A-Za-z0-9]{16,40}$/.test(reference) && type.startsWith("charge.")) {
    const sync = await syncPaystackPayment(reference);
    result = sync.ok ? `gift:${sync.giftStatus}` : `error:${sync.error}`;
    if (!sync.ok && sync.error === "provider_error") {
      // Let Paystack retry later; remove the marker so the retry is processed.
      await db.from("webhook_events").delete().eq("event_key", eventKey);
      return json({ ok: false }, 503);
    }
  }
  await db.from("webhook_events").update({ result, processed_at: new Date().toISOString() }).eq("event_key", eventKey);
  return json({ ok: true });
}
