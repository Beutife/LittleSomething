import { giftRequestSchema, firstError, looksAutomated } from "@/lib/validation";
import { fail, isSameOrigin, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { findPublicCelebration } from "@/lib/public/celebration";
import { createServiceClient } from "@/lib/supabase/admin";
import { getPaymentFlags } from "@/lib/flags";
import { choosePaymentMode, type CreatorPaymentMethod } from "@/lib/payments/mode";
import { generateClaimToken, generateReference, sha256 } from "@/lib/tokens";
import { initializeSplitTransaction } from "@/lib/paystack/client";
import { getServerEnv } from "@/lib/env";
import { transferCode } from "@/lib/payments/bank-transfer";
import { feeBearerFor, platformFeeKobo } from "@/lib/fees";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail("Forbidden", 403);
  if (!(await rateLimit("gift", 10, 600))) return fail("Too many attempts. Please wait a few minutes.", 429);

  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return fail("Invalid request", 400);
  }
  const parsed = giftRequestSchema.safeParse(body);
  if (!parsed.success) return fail(firstError(parsed.error), 422);
  const g = parsed.data;
  if (g.website || looksAutomated(g.started_at)) return fail("Please try again", 400);

  const page = await findPublicCelebration(g.username);
  if (!page) return fail("This page is not available", 404);

  const db = createServiceClient();

  // Validate the target belongs to this celebration and is active.
  let wishlistItemId: string | null = null;
  let goalId: string | null = null;
  if (g.kind === "wishlist" || g.kind === "goal") {
    const table = g.kind === "wishlist" ? "wishlist_items" : "gift_goals";
    const { data: target } = await db
      .from(table)
      .select("id")
      .eq("id", g.target_id!)
      .eq("celebration_id", page.celebrationId)
      .eq("is_active", true)
      .maybeSingle();
    if (!target) return fail("That item is no longer available", 404);
    if (g.kind === "wishlist") wishlistItemId = target.id;
    else goalId = target.id;
  }

  const { data: method } = await db
    .from("creator_payment_methods")
    .select("paystack_payment_link, paystack_subaccount_code, subaccount_status, transfer_bank_name, transfer_account_number, transfer_account_name")
    .eq("owner_id", page.profileId)
    .maybeSingle();
  const flags = await getPaymentFlags();
  const mode = choosePaymentMode(flags, (method as CreatorPaymentMethod | null) ?? null);
  if (!mode) return fail(`${page.displayName} hasn't set up gifts yet. You can still leave a note!`, 409);

  if (mode === "platform_split" && !g.supporter_email) {
    return fail("Paystack needs an email address to send your receipt", 422);
  }

  const reference = generateReference();
  const manual = mode === "creator_link" || mode === "bank_transfer"; // confirmed by the creator, not a processor
  const claimToken = manual ? generateClaimToken() : null;
  const supporterName = g.is_anonymous ? null : g.supporter_name ?? null;

  const { data: gift, error: giftErr } = await db
    .from("gifts")
    .insert({
      celebration_id: page.celebrationId,
      recipient_id: page.profileId,
      kind: g.kind,
      wishlist_item_id: wishlistItemId,
      goal_id: goalId,
      amount_kobo: g.amount, // integer kobo, validated server-side
      currency: "NGN",
      supporter_name: supporterName,
      supporter_email: g.supporter_email ?? null,
      is_anonymous: g.is_anonymous,
      status: mode === "platform_split" ? "pending" : "awaiting_external",
      payment_mode: mode,
      reference,
      external_claim_token_hash: claimToken ? sha256(claimToken) : null,
    })
    .select("id")
    .single();
  if (giftErr || !gift) {
    console.error("gift insert failed", giftErr?.message);
    return fail("We couldn't start your gift. Please try again.", 500);
  }

  if (g.message) {
    await db.from("messages").insert({
      celebration_id: page.celebrationId,
      recipient_id: page.profileId,
      gift_id: gift.id,
      author_name: supporterName,
      is_anonymous: g.is_anonymous,
      body: g.message,
      visibility: g.message_public ? "public" : "private",
      awaiting_payment: true, // revealed only once the gift is confirmed
    });
  }

  if (mode === "bank_transfer") {
    // Revealed only to a visitor who has started a gift (never in the page HTML).
    return json({
      ok: true,
      mode,
      reference,
      claimToken,
      amountKobo: g.amount,
      transferCode: transferCode(reference),
      bank: {
        bankName: method!.transfer_bank_name,
        accountNumber: method!.transfer_account_number,
        accountName: method!.transfer_account_name,
      },
    });
  }

  if (mode === "creator_link") {
    return json({
      ok: true,
      mode,
      reference,
      claimToken,
      paymentUrl: method!.paystack_payment_link,
      amountKobo: g.amount,
    });
  }

  // Paystack Popup with 90/10 split (only reachable when flag + approval + verified payout account)
  const env = getServerEnv();
  const platformFee = platformFeeKobo(g.amount, env.PLATFORM_FEE_PERCENT);
  const bearer = feeBearerFor(env.PLATFORM_FEE_PERCENT);
  const { error: recErr } = await db.from("payment_records").insert({
    gift_id: gift.id,
    reference,
    expected_amount_kobo: g.amount,
    expected_currency: "NGN",
    expected_subaccount: method!.paystack_subaccount_code,
    expected_platform_fee_kobo: platformFee,
    fee_bearer: bearer,
    status: "initialized",
  });
  if (recErr) {
    await db.from("gifts").update({ status: "failed", status_reason: "Could not record payment" }).eq("id", gift.id);
    return fail("We couldn't start your payment. Please try again.", 500);
  }

  try {
    const init = await initializeSplitTransaction({
      email: g.supporter_email!,
      amountKobo: g.amount,
      reference,
      callbackUrl: `${env.SITE_URL}/pay/callback`,
      subaccountCode: method!.paystack_subaccount_code!,
      platformFeeKobo: platformFee,
      bearer,
      metadata: { gift_id: gift.id, celebration_id: page.celebrationId },
    });
    if (init.reference !== reference || !init.authorization_url.startsWith("https://") || !init.access_code) {
      throw new Error("Unexpected initialize response");
    }
    // access_code opens Paystack Popup in the browser; authorization_url is the redirect fallback.
    return json({ ok: true, mode, reference, accessCode: init.access_code, authorizationUrl: init.authorization_url });
  } catch (e) {
    console.error("paystack initialize failed", (e as Error).message);
    await db.from("payment_records").update({ status: "failed", failure_reason: "Initialization failed" }).eq("reference", reference);
    await db.from("gifts").update({ status: "failed", status_reason: "Payment could not be started" }).eq("id", gift.id);
    return fail("Paystack is not available right now. No money was taken. Please try again.", 502);
  }
}
