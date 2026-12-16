import { externalReportSchema } from "@/lib/validation";
import { fail, isSameOrigin, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/admin";
import { safeEqualHex, sha256 } from "@/lib/tokens";

export const dynamic = "force-dynamic";

/**
 * Mode A: the visitor tells us they completed payment on the creator's own
 * Paystack page. This is recorded as `externally_reported` — NOT as received.
 * Only the creator can confirm it after checking their Paystack account.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail("Forbidden", 403);
  if (!(await rateLimit("gift-report", 20, 600))) return fail("Too many attempts", 429);
  let body: unknown;
  try {
    body = await readJson(req, 2_000);
  } catch {
    return fail("Invalid request", 400);
  }
  const parsed = externalReportSchema.safeParse(body);
  if (!parsed.success) return fail("Invalid request", 422);

  const db = createServiceClient();
  const { data: gift } = await db
    .from("gifts")
    .select("id, status, payment_mode, external_claim_token_hash")
    .eq("reference", parsed.data.reference)
    .maybeSingle();
  if (
    !gift ||
    !["creator_link", "bank_transfer"].includes(gift.payment_mode) ||
    !gift.external_claim_token_hash ||
    !safeEqualHex(gift.external_claim_token_hash, sha256(parsed.data.claim_token))
  ) {
    return fail("Gift not found", 404);
  }
  if (gift.status !== "awaiting_external") return json({ ok: true, status: gift.status });

  const { data: updated } = await db
    .from("gifts")
    .update({ status: "externally_reported", status_reason: gift.payment_mode === "bank_transfer" ? "Supporter says they sent a bank transfer" : "Supporter reported payment via creator link" })
    .eq("id", gift.id)
    .eq("status", "awaiting_external")
    .select("status")
    .maybeSingle();
  return json({ ok: true, status: updated?.status ?? gift.status });
}
