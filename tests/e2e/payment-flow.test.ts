/**
 * END-TO-END: the full creator → visitor → payout journey.
 *
 * Real: migrations + RLS (PGlite), API routes, server actions, payment sync,
 *       webhook signature checks, fee maths.
 * Simulated: Paystack's HTTP API (fake-paystack.ts) and the browser.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { computePaystackSignature } from "@/lib/paystack/signature";
import { pgClient } from "./pg-supabase";
import { createFakePaystack } from "./fake-paystack";

const h = vi.hoisted(() => ({
  db: null as unknown as import("@electric-sql/pglite").PGlite,
  actingUser: { id: "", email: "" },
  paystack: null as unknown as ReturnType<typeof import("./fake-paystack").createFakePaystack>,
}));

process.env.PAYSTACK_SECRET_KEY = "sk_test_e2e_secret";
process.env.PLATFORM_FEE_PERCENT = "10";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SITE_URL = "https://littlesomething.test";
delete process.env.PAYSTACK_SPLIT_PAYMENTS_APPROVED;

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { pgClient } = await import("./pg-supabase");
  return { createServiceClient: () => pgClient(h.db, "service_role") };
});
vi.mock("@/lib/auth", async () => {
  const { pgClient } = await import("./pg-supabase");
  const ctx = () => ({ supabase: pgClient(h.db, "authenticated", h.actingUser.id), user: h.actingUser });
  return {
    requireUser: async () => ctx(),
    getUser: async () => ctx(),
    requireAdmin: async () => ctx(),
    isAdmin: async () => true,
  };
});
vi.mock("@/lib/paystack/client", () => ({
  listBanks: () => h.paystack.listBanks(),
  resolveAccount: (a: string, b: string) => h.paystack.resolveAccount(a, b),
  createSubaccount: (s: never) => h.paystack.createSubaccount(s),
  updateSubaccount: (c: string, s: never) => h.paystack.updateSubaccount(c, s),
  setSubaccountActive: (c: string, n: string, a: boolean) => h.paystack.setSubaccountActive(c, n, a),
  initializeSplitTransaction: (p: never) => h.paystack.initializeSplitTransaction(p),
  verifyTransaction: (r: string) => h.paystack.verifyTransaction(r),
}));

const CREATOR = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "beulah@example.com" };
const ADMIN = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", email: "admin@example.com" };
const ORIGIN = "https://littlesomething.test";

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const postJson = (handler: (r: Request) => Promise<Response>, url: string, body: unknown) =>
  handler(new Request(ORIGIN + url, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify(body) }));
const startedAt = () => Date.now() - 15_000;

async function sql<T = Record<string, unknown>>(q: string, params: unknown[] = []) {
  return (await h.db.query<T>(q, params)).rows;
}

let goalId = "";
let itemId = "";

beforeAll(async () => {
  h.db = new PGlite({ extensions: { citext } });
  h.paystack = createFakePaystack();
  await h.db.exec(readFileSync(path.join(__dirname, "../db/supabase-stubs.sql"), "utf8"));
  const dir = path.join(__dirname, "../../supabase/migrations");
  for (const f of readdirSync(dir).sort()) await h.db.exec(readFileSync(path.join(dir, f), "utf8"));
  await h.db.exec("grant all on all tables in schema public to service_role; grant execute on all functions in schema public to service_role;");
  await h.db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${CREATOR.id}', '${CREATOR.email}', '{"display_name":"Beulah Ude"}'),
    ('${ADMIN.id}', '${ADMIN.email}', '{"display_name":"Admin"}');
    insert into public.admin_roles (user_id, role) values ('${ADMIN.id}', 'admin');`);
}, 60_000);

describe("LittleSomething end-to-end payment flow", () => {
  it("1. creator sets up and publishes a page, and gets a working share link", async () => {
    h.actingUser = CREATOR;
    const a = await import("@/app/dashboard/actions");
    expect((await a.saveProfile({}, form({ username: "beulah", display_name: "Beulah Ude", bio: "Final-year MSE @ OAU" }))).ok).toBe(true);
    expect((await a.saveCelebration({}, form({ type: "convocation", title: "Beulah's Convocation 🎓", theme: "sunrise" }))).ok).toBe(true);
    expect((await a.saveGoal({}, form({ title: "Help me get a laptop", target_amount: "500000" }))).ok).toBe(true);
    expect((await a.saveWishlistItem({}, form({ name: "Headphones", target_amount: "85000" }))).ok).toBe(true);
    goalId = (await sql<{ id: string }>(`select id from public.gift_goals`))[0]!.id;
    itemId = (await sql<{ id: string }>(`select id from public.wishlist_items`))[0]!.id;

    const { findPublicCelebration } = await import("@/lib/public/celebration");
    expect(await findPublicCelebration("beulah")).toBeNull(); // draft: link not live yet
    expect((await a.setPublished(true)).ok).toBe(true);
    expect(await findPublicCelebration("beulah")).toMatchObject({ username: "beulah", displayName: "Beulah Ude" });

    // what a visitor (anon) can see at /u/beulah
    const anon = pgClient(h.db, "anon");
    const { data: pub } = await anon.from("celebrations").select("id, title").maybeSingle();
    expect(pub).toMatchObject({ title: "Beulah's Convocation 🎓" });
  });

  it("2. gifts stay closed until the creator connects a payout account", async () => {
    const { POST } = await import("@/app/api/gifts/route");
    const res = await postJson(POST, "/api/gifts", { username: "beulah", kind: "gift", amount: "1000", supporter_email: "tolu@example.com", started_at: startedAt() });
    expect(res.status).toBe(409);
  });

  it("3. creator connects a payout account through Paystack (resolve → confirm → subaccount)", async () => {
    h.actingUser = CREATOR;
    const p = await import("@/app/dashboard/payments/actions");
    const checked = await p.checkPayoutAccount({ step: "idle" }, form({ bank_code: "999992", account_number: "8031234567" }));
    expect(checked).toMatchObject({ step: "confirm", accountName: "BEULAH UDE", bankName: expect.stringContaining("OPay") });

    const done = await p.connectPayoutAccount({ step: "idle" }, form({ bank_code: "999992", account_number: "8031234567", confirmed_account_name: "BEULAH UDE" }));
    expect(done.step).toBe("done");

    const [m] = await sql<Record<string, unknown>>(`select * from public.creator_payment_methods where owner_id = $1`, [CREATOR.id]);
    expect(m).toMatchObject({ subaccount_status: "verified", settlement_account_last4: "4567", settlement_account_name: "BEULAH UDE" });
    expect(Number(m!.platform_percentage)).toBe(10);
    expect(JSON.stringify(m)).not.toContain("8031234567"); // full account number never stored
    expect(h.paystack.state.subaccounts.get(String(m!.paystack_subaccount_code))).toMatchObject({ percentage: 10, account: "8031234567" });
  });

  it("4. admin switches on payments (allowed with a test key before live approval)", async () => {
    h.actingUser = ADMIN;
    const { setFeatureFlag } = await import("@/app/admin/actions");
    expect(await setFeatureFlag("platform_split_payments", true)).toMatchObject({ ok: true });
    const { getPaymentFlags } = await import("@/lib/flags");
    expect((await getPaymentFlags()).platformSplit).toBe(true);
  });

  let ref1 = "";
  it("5. visitor sends ₦5,000 to the laptop goal: server initialises a 90/10 split for Popup", async () => {
    const { POST } = await import("@/app/api/gifts/route");
    const res = await postJson(POST, "/api/gifts", {
      username: "beulah", kind: "goal", target_id: goalId, amount: "5000", supporter_name: "Tolu",
      supporter_email: "tolu@example.com", message: "So proud of you!", message_public: true, started_at: startedAt(),
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, mode: "platform_split", accessCode: expect.stringMatching(/^acc_LS_/) });
    ref1 = body.reference;

    const txn = h.paystack.state.txns.get(ref1)!;
    expect(txn).toMatchObject({ amount: 500_000, charge: 50_000, bearer: "account" }); // ₦5,000; LittleSomething ₦500; creator ₦4,500
    const [g] = await sql(`select status from public.gifts where reference = $1`, [ref1]);
    expect(g!.status).toBe("pending");
    // note is hidden until payment is confirmed
    expect(await sql(`select id from public.messages where awaiting_payment = false and body = 'So proud of you!'`)).toHaveLength(0);
  });

  it("6. nothing counts before Paystack confirms, even if the visitor 'claims' success", async () => {
    const { POST } = await import("@/app/api/payments/verify/route");
    const res = await postJson(POST, "/api/payments/verify", { reference: ref1, status: "success" });
    expect((await res.json()).status).toBe("pending");
    const [goal] = await sql(`select raised_kobo from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal!.raised_kobo)).toBe(0);
  });

  it("7. visitor pays in the Popup → server verifies → gift, goal and wall update", async () => {
    h.paystack.pay(ref1);
    const { POST } = await import("@/app/api/payments/verify/route");
    const res = await postJson(POST, "/api/payments/verify", { reference: ref1 });
    expect(await res.json()).toEqual({ ok: true, status: "verified" });

    const [goal] = await sql(`select raised_kobo, contributor_count from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal!.raised_kobo)).toBe(500_000);
    expect(goal!.contributor_count).toBe(1);

    const anon = pgClient(h.db, "anon");
    const { data: wall } = await anon.from("messages").select("body, author_name");
    expect(wall).toEqual([{ body: "So proud of you!", author_name: "Tolu" }]);

    const [rec] = await sql(`select status, verified_at, expected_platform_fee_kobo, fee_bearer from public.payment_records where reference = $1`, [ref1]);
    expect(rec).toMatchObject({ status: "success", fee_bearer: "account" });
    expect(Number(rec!.expected_platform_fee_kobo)).toBe(50_000);
    expect(rec!.verified_at).not.toBeNull();
  });

  it("8. Paystack's webhook (and its retries) don't double-count", async () => {
    const { POST } = await import("@/app/api/paystack/webhook/route");
    const raw = JSON.stringify({ event: "charge.success", data: { id: 1, reference: ref1, amount: 500000, status: "success" } });
    const sig = computePaystackSignature(raw, "sk_test_e2e_secret");
    const send = () => POST(new Request(ORIGIN + "/api/paystack/webhook", { method: "POST", headers: { "x-paystack-signature": sig }, body: raw }));
    expect((await send()).status).toBe(200);
    expect(await (await send()).json()).toMatchObject({ duplicate: true });
    // forged webhook is rejected
    const forged = await POST(new Request(ORIGIN + "/api/paystack/webhook", { method: "POST", headers: { "x-paystack-signature": "ab".repeat(64) }, body: raw }));
    expect(forged.status).toBe(401);

    const [goal] = await sql(`select raised_kobo, contributor_count from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal!.raised_kobo)).toBe(500_000);
    expect(goal!.contributor_count).toBe(1);
  });

  it("9. a tampered amount is rejected and flagged for admin review", async () => {
    const { POST } = await import("@/app/api/gifts/route");
    const body = await (await postJson(POST, "/api/gifts", { username: "beulah", kind: "wishlist", target_id: itemId, amount: "20000", supporter_email: "x@example.com", started_at: startedAt() })).json();
    h.paystack.tamperAmount(body.reference, 100); // paid ₦1 instead of ₦20,000
    const v = await import("@/app/api/payments/verify/route");
    expect((await (await postJson(v.POST, "/api/payments/verify", { reference: body.reference })).json()).status).toBe("failed");
    const [rec] = await sql(`select needs_review from public.payment_records where reference = $1`, [body.reference]);
    expect(rec!.needs_review).toBe(true);
    const [item] = await sql(`select raised_kobo from public.wishlist_items where id = $1`, [itemId]);
    expect(Number(item!.raised_kobo)).toBe(0);
  });

  it("10. a cancelled Popup is recorded as abandoned, not received", async () => {
    const { POST } = await import("@/app/api/gifts/route");
    const body = await (await postJson(POST, "/api/gifts", { username: "beulah", kind: "surprise", amount: "2000", supporter_email: "y@example.com", is_anonymous: true, started_at: startedAt() })).json();
    h.paystack.cancel(body.reference);
    const v = await import("@/app/api/payments/verify/route");
    expect((await (await postJson(v.POST, "/api/payments/verify", { reference: body.reference })).json()).status).toBe("abandoned");
  });

  it("11. creator dashboard shows only confirmed money", async () => {
    const creator = pgClient(h.db, "authenticated", CREATOR.id);
    const { data } = await creator.rpc("creator_gift_summary");
    const s = (data as Array<Record<string, unknown>>)[0]!;
    expect(Number(s.total_confirmed_kobo)).toBe(500_000);
    expect(Number(s.confirmed_count)).toBe(1);
    const { data: gifts } = await creator.from("gifts").select("status");
    expect((gifts as Array<{ status: string }>).map((g) => g.status).sort()).toEqual(["abandoned", "failed", "verified"]);
  });

  it("12. creator can switch to another bank; the same Paystack subaccount is updated", async () => {
    h.actingUser = CREATOR;
    const p = await import("@/app/dashboard/payments/actions");
    const [before] = await sql(`select paystack_subaccount_code from public.creator_payment_methods where owner_id = $1`, [CREATOR.id]);
    const done = await p.connectPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: "0123456789", confirmed_account_name: "BEULAH CHIOMA UDE" }));
    expect(done.step).toBe("done");
    const [after] = await sql(`select paystack_subaccount_code, settlement_bank_name, settlement_account_last4 from public.creator_payment_methods where owner_id = $1`, [CREATOR.id]);
    expect(after).toMatchObject({ paystack_subaccount_code: before!.paystack_subaccount_code, settlement_bank_name: "Access Bank", settlement_account_last4: "6789" });
    expect(await sql(`select action from public.audit_log where action like 'payout_%' order by created_at`)).toEqual([
      { action: "payout_account_connected" }, { action: "payout_account_changed" },
    ]);
  });

  it("13. admin can pause payouts; new gifts are then refused", async () => {
    h.actingUser = ADMIN;
    const { setPayoutStatus } = await import("@/app/admin/actions");
    expect(await setPayoutStatus(CREATOR.id, "rejected")).toMatchObject({ ok: true });
    const { POST } = await import("@/app/api/gifts/route");
    const res = await postJson(POST, "/api/gifts", { username: "beulah", kind: "gift", amount: "1000", supporter_email: "z@example.com", started_at: startedAt() });
    expect(res.status).toBe(409);
    await setPayoutStatus(CREATOR.id, "verified");
    const ok = await postJson(POST, "/api/gifts", { username: "beulah", kind: "gift", amount: "1000", supporter_email: "z@example.com", started_at: startedAt() });
    expect(ok.status).toBe(200);
  });

  it("14. FREE MODE (PLATFORM_FEE_PERCENT=0): money goes straight to the creator, who bears Paystack's fee", async () => {
    process.env.PLATFORM_FEE_PERCENT = "0";
    try {
      const { POST } = await import("@/app/api/gifts/route");
      const body = await (await postJson(POST, "/api/gifts", { username: "beulah", kind: "gift", amount: "10000", supporter_email: "free@example.com", started_at: startedAt() })).json();
      expect(body).toMatchObject({ ok: true, mode: "platform_split" });
      expect(h.paystack.state.txns.get(body.reference)).toMatchObject({ amount: 1_000_000, charge: 0, bearer: "subaccount" });
      h.paystack.pay(body.reference);
      const v = await import("@/app/api/payments/verify/route");
      expect((await (await postJson(v.POST, "/api/payments/verify", { reference: body.reference })).json()).status).toBe("verified");
      const [rec] = await sql(`select fee_bearer, expected_platform_fee_kobo from public.payment_records where reference = $1`, [body.reference]);
      expect(rec).toMatchObject({ fee_bearer: "subaccount" });
      expect(Number(rec!.expected_platform_fee_kobo)).toBe(0);
    } finally {
      process.env.PLATFORM_FEE_PERCENT = "10";
    }
  });

  it("15. a visitor can sign up and get their own page and link", async () => {
    const VISITOR = { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", email: "tolu@example.com" };
    await h.db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${VISITOR.id}', '${VISITOR.email}', '{"display_name":"Tolu"}')`);
    h.actingUser = VISITOR;
    const a = await import("@/app/dashboard/actions");
    expect((await a.saveProfile({}, form({ username: "tolu", display_name: "Tolu" }))).ok).toBe(true);
    expect((await a.saveCelebration({}, form({ type: "birthday", title: "Tolu turns 25 🎂", theme: "confetti" }))).ok).toBe(true);
    expect((await a.setPublished(true)).ok).toBe(true);
    const { findPublicCelebration } = await import("@/lib/public/celebration");
    expect(await findPublicCelebration("tolu")).toMatchObject({ username: "tolu" });
    // Tolu can't touch Beulah's page
    const tolu = pgClient(h.db, "authenticated", VISITOR.id);
    await tolu.from("celebrations").update({ title: "hacked" }).eq("owner_id", CREATOR.id);
    const [c] = await sql(`select title from public.celebrations where owner_id = $1`, [CREATOR.id]);
    expect(c!.title).toBe("Beulah's Convocation 🎓");
  });

  // -------------------------------------------------------------------------
  // DIRECT BANK TRANSFER (default, free, no processor)
  // -------------------------------------------------------------------------
  it("16. creator adds bank details; they are validated and never public", async () => {
    h.actingUser = CREATOR;
    const p = await import("@/app/dashboard/payments/actions");
    const bad = await p.saveBankTransferDetails({}, form({ transfer_bank_name: "OPay", transfer_account_number: "12345", transfer_account_name: "Beulah Ude" }));
    expect(bad.errors?.transfer_account_number).toBeTruthy();
    const ok = await p.saveBankTransferDetails({}, form({ transfer_bank_name: "OPay", transfer_account_number: "8031234567", transfer_account_name: "Beulah Ude" }));
    expect(ok.ok).toBe(true);
    const [m] = await sql(`select transfer_bank_name, transfer_account_number, transfer_account_name from public.creator_payment_methods where owner_id = $1`, [CREATOR.id]);
    expect(m).toEqual({ transfer_bank_name: "OPay", transfer_account_number: "8031234567", transfer_account_name: "BEULAH UDE" });
    // visitors can't read anyone's bank details directly
    const anon = pgClient(h.db, "anon");
    expect((await anon.from("creator_payment_methods").select("transfer_account_number")).error).toBeTruthy();
    const other = pgClient(h.db, "authenticated", "dddddddd-dddd-4ddd-8ddd-dddddddddddd");
    expect((await other.from("creator_payment_methods").select("transfer_account_number").eq("owner_id", CREATOR.id)).data).toEqual([]);
  });

  let transferRef = "";
  let claimToken = "";
  it("17. visitor sends ₦3,000 to the goal: gets the bank details and a transfer code, nothing counts yet", async () => {
    const { POST } = await import("@/app/api/gifts/route");
    const res = await postJson(POST, "/api/gifts", {
      username: "beulah", kind: "goal", target_id: goalId, amount: "3000", supporter_name: "Ada",
      message: "Congrats Beu!", message_public: true, started_at: startedAt(),
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      ok: true, mode: "bank_transfer", amountKobo: 300_000,
      bank: { bankName: "OPay", accountNumber: "8031234567", accountName: "BEULAH UDE" },
      transferCode: expect.stringMatching(/^LS-[A-Z0-9]{6}$/),
    });
    transferRef = body.reference;
    claimToken = body.claimToken;
    const [g] = await sql(`select status, payment_mode from public.gifts where reference = $1`, [transferRef]);
    expect(g).toEqual({ status: "awaiting_external", payment_mode: "bank_transfer" });
    const [goal] = await sql(`select raised_kobo from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal!.raised_kobo)).toBe(500_000); // unchanged from the earlier Paystack gift
  });

  it("18. 'I've sent it' needs the visitor's secret token and still doesn't count as received", async () => {
    const { POST } = await import("@/app/api/gifts/report/route");
    expect((await postJson(POST, "/api/gifts/report", { reference: transferRef, claim_token: "x".repeat(43) })).status).toBe(404);
    const res = await postJson(POST, "/api/gifts/report", { reference: transferRef, claim_token: claimToken });
    expect(await res.json()).toMatchObject({ ok: true, status: "externally_reported" });
    const [goal] = await sql(`select raised_kobo from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal!.raised_kobo)).toBe(500_000);
    expect(await sql(`select id from public.messages where body = 'Congrats Beu!' and awaiting_payment = false`)).toHaveLength(0);
  });

  it("19. only the creator can confirm; then the goal moves and the note appears", async () => {
    const [g] = await sql<{ id: string }>(`select id from public.gifts where reference = $1`, [transferRef]);
    h.actingUser = { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", email: "tolu@example.com" };
    const a = await import("@/app/dashboard/actions");
    expect((await a.reviewExternalGift(g!.id, true)).ok).toBeFalsy(); // someone else can't confirm it
    h.actingUser = CREATOR;
    expect((await a.reviewExternalGift(g!.id, true)).ok).toBe(true);

    const [after] = await sql(`select status from public.gifts where id = $1`, [g!.id]);
    expect(after!.status).toBe("creator_confirmed");
    const [goal] = await sql(`select raised_kobo, contributor_count from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal!.raised_kobo)).toBe(800_000);
    expect(goal!.contributor_count).toBe(2);
    const anon = pgClient(h.db, "anon");
    const { data: wall } = await anon.from("messages").select("body").eq("body", "Congrats Beu!");
    expect(wall).toHaveLength(1);
  });

  it("20. a transfer that never arrives can be marked not received, and never counts", async () => {
    const { POST } = await import("@/app/api/gifts/route");
    const body = await (await postJson(POST, "/api/gifts", { username: "beulah", kind: "gift", amount: "1000", started_at: startedAt() })).json();
    const [g] = await sql<{ id: string }>(`select id from public.gifts where reference = $1`, [body.reference]);
    h.actingUser = CREATOR;
    const a = await import("@/app/dashboard/actions");
    expect((await a.reviewExternalGift(g!.id, false)).ok).toBe(true);
    const creator = pgClient(h.db, "authenticated", CREATOR.id);
    const { data } = await creator.rpc("creator_gift_summary");
    const s = (data as Array<Record<string, unknown>>)[0]!;
    // 500k Paystack + 1,000,000 free-mode Paystack + 300k transfer
    expect(Number(s.total_confirmed_kobo)).toBe(500_000 + 1_000_000 + 300_000);
  });

  it("21. if the creator removes their bank details, gifts pause again", async () => {
    h.actingUser = CREATOR;
    const p = await import("@/app/dashboard/payments/actions");
    expect((await p.removeBankTransferDetails()).ok).toBe(true);
    // Paystack split is still switched on in this test run, so the page falls back to it
    const { getPaymentFlags } = await import("@/lib/flags");
    const { choosePaymentMode } = await import("@/lib/payments/mode");
    const [m] = await sql(`select * from public.creator_payment_methods where owner_id = $1`, [CREATOR.id]);
    expect(choosePaymentMode(await getPaymentFlags(), m as never)).toBe("platform_split");
    expect(choosePaymentMode({ bankTransfers: true, creatorLinks: false, platformSplit: false }, m as never)).toBeNull();
  });
});
