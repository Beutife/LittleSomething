import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type Call } from "./fake-db";
import { sha256 } from "@/lib/tokens";

let fake = createFakeDb();
let flags = { creatorLinks: true, platformSplit: false };
let method: Record<string, unknown> | null = null;
const initialize = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => fake.client }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/flags", () => ({ getPaymentFlags: async () => flags }));
vi.mock("@/lib/public/celebration", () => ({
  findPublicCelebration: async (u: string) =>
    u === "beulah" ? { profileId: "11111111-1111-4111-8111-111111111111", username: "beulah", displayName: "Beulah", celebrationId: "22222222-2222-4222-8222-222222222222" } : null,
}));
vi.mock("@/lib/paystack/client", () => ({ initializeSplitTransaction: (p: unknown) => initialize(p) }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ SITE_URL: "https://littlesomething.test", PLATFORM_FEE_PERCENT: 10 }) }));

const { POST } = await import("@/app/api/gifts/route");

const LINK = "https://paystack.com/pay/beulah";
const body = (extra: Record<string, unknown> = {}) => ({
  username: "beulah", kind: "gift", amount: "2500", supporter_name: "Tolu", started_at: Date.now() - 10_000, ...extra,
});
const post = (b: unknown) =>
  POST(new Request("https://littlesomething.test/api/gifts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }));
const giftInsert = () => fake.calls.find((c: Call) => c.table === "gifts" && c.op === "insert")?.payload as Record<string, unknown> | undefined;

function setupDb() {
  fake = createFakeDb({
    "creator_payment_methods:select": () => ({ data: method }),
    "gifts:insert": { data: { id: "33333333-3333-4333-8333-333333333333" } },
    "wishlist_items:select": (c) => ({ data: c.filters.some(([, col, v]) => col === "id" && v === "44444444-4444-4444-8444-444444444444") ? { id: "44444444-4444-4444-8444-444444444444" } : null }),
  });
}

describe("POST /api/gifts", () => {
  // Default: the (off-by-default) personal-link fallback, for the generic validation tests.
  beforeEach(() => {
    flags = { creatorLinks: true, platformSplit: false };
    method = { paystack_payment_link: LINK, paystack_subaccount_code: null, subaccount_status: "none" };
    initialize.mockReset();
    setupDb();
  });

  it("creates an unconfirmed gift and returns the creator's link (Mode A)", async () => {
    const res = await post(body());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ ok: true, mode: "creator_link", paymentUrl: LINK, amountKobo: 250_000 });
    const g = giftInsert()!;
    expect(g.amount_kobo).toBe(250_000);
    expect(g.status).toBe("awaiting_external");
    expect(g.reference).toMatch(/^LS_[A-Za-z0-9]{24}$/);
    // the claim token is only stored hashed
    expect(g.external_claim_token_hash).toBe(sha256(json.claimToken));
    expect(JSON.stringify(g)).not.toContain(json.claimToken);
    expect(initialize).not.toHaveBeenCalled();
  });

  it("never lets the browser choose status, recipient or reference", async () => {
    await post(body({ status: "verified", recipient_id: "attacker", reference: "LS_chosenbyattacker000000", amount_kobo: 1 }));
    const g = giftInsert()!;
    expect(g.status).toBe("awaiting_external");
    expect(g.recipient_id).toBe("11111111-1111-4111-8111-111111111111");
    expect(g.reference).not.toBe("LS_chosenbyattacker000000");
    expect(g.amount_kobo).toBe(250_000);
  });

  it("rejects amounts under ₦100", async () => {
    const res = await post(body({ amount: "50" }));
    expect(res.status).toBe(422);
    expect(giftInsert()).toBeUndefined();
  });

  it("rejects bots (honeypot / instant submit)", async () => {
    expect((await post(body({ website: "x" }))).status).toBe(422);
    expect((await post(body({ started_at: Date.now() }))).status).toBe(400);
    expect(giftInsert()).toBeUndefined();
  });

  it("refuses when the creator has no payment method", async () => {
    method = { ...method!, paystack_payment_link: null };
    const res = await post(body());
    expect(res.status).toBe(409);
    expect(giftInsert()).toBeUndefined();
  });

  it("rejects wishlist targets that don't belong to this page", async () => {
    const res = await post(body({ kind: "wishlist", target_id: "55555555-5555-4555-8555-555555555555" }));
    expect(res.status).toBe(404);
    const ok = await post(body({ kind: "wishlist", target_id: "44444444-4444-4444-8444-444444444444" }));
    expect(ok.status).toBe(200);
  });

  it("does not use split payments while the flag is off, even with a verified subaccount", async () => {
    method = { paystack_payment_link: LINK, paystack_subaccount_code: "ACCT_x", subaccount_status: "verified" };
    const json = await (await post(body())).json();
    expect(json.mode).toBe("creator_link");
    expect(initialize).not.toHaveBeenCalled();
  });

  it("Popup checkout: initialises a 90/10 split server-side and returns only the access code", async () => {
    flags = { creatorLinks: false, platformSplit: true };
    method = { paystack_payment_link: null, paystack_subaccount_code: "ACCT_creator", subaccount_status: "verified" };
    initialize.mockImplementation(async (p: { reference: string }) => ({ authorization_url: "https://checkout.paystack.com/abc", reference: p.reference, access_code: "acc_123" }));
    const res = await post(body({ supporter_email: "tolu@example.com" }));
    const json = await res.json();
    expect(json).toMatchObject({ ok: true, mode: "platform_split", accessCode: "acc_123", authorizationUrl: "https://checkout.paystack.com/abc" });
    expect(giftInsert()!.status).toBe("pending");
    const rec = fake.calls.find((c) => c.table === "payment_records" && c.op === "insert")!.payload as Record<string, unknown>;
    expect(rec).toMatchObject({
      expected_amount_kobo: 250_000, expected_currency: "NGN", expected_subaccount: "ACCT_creator",
      expected_platform_fee_kobo: 25_000, fee_bearer: "account", status: "initialized",
    });
    expect(initialize.mock.calls[0]![0]).toMatchObject({ amountKobo: 250_000, platformFeeKobo: 25_000, subaccountCode: "ACCT_creator", reference: json.reference });
  });

  it("Popup checkout never pays a paused payout account", async () => {
    flags = { creatorLinks: false, platformSplit: true };
    method = { paystack_payment_link: null, paystack_subaccount_code: "ACCT_creator", subaccount_status: "rejected" };
    const res = await post(body({ supporter_email: "tolu@example.com" }));
    expect(res.status).toBe(409);
    expect(initialize).not.toHaveBeenCalled();
  });

  it("Mode B: requires an email and marks the gift failed if Paystack is down", async () => {
    flags = { creatorLinks: false, platformSplit: true };
    method = { paystack_payment_link: null, paystack_subaccount_code: "ACCT_creator", subaccount_status: "verified" };
    expect((await post(body())).status).toBe(422);
    initialize.mockRejectedValue(new Error("down"));
    const res = await post(body({ supporter_email: "tolu@example.com" }));
    expect(res.status).toBe(502);
    const update = fake.calls.find((c) => c.table === "gifts" && c.op === "update")!.payload as Record<string, unknown>;
    expect(update.status).toBe("failed");
  });
});
