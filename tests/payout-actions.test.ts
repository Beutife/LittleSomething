import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "./fake-db";

let fake = createFakeDb();
let rateOk = true;
const resolveAccount = vi.fn();
const createSubaccount = vi.fn();
const updateSubaccount = vi.fn();
const USER = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "beulah@example.com" };

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({
    user: USER,
    supabase: { from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { display_name: "Beulah", is_suspended: false } }) }) }) }) },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({ ...fake.client, rpc: async () => ({ data: rateOk, error: null }) }),
}));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ PAYSTACK_SECRET_KEY: "sk_test_x", PLATFORM_FEE_PERCENT: 10 }) }));
vi.mock("@/lib/paystack/client", () => ({
  listBanks: async () => [{ name: "Access Bank", code: "044", active: true }],
  resolveAccount: (...a: unknown[]) => resolveAccount(...a),
  createSubaccount: (...a: unknown[]) => createSubaccount(...a),
  updateSubaccount: (...a: unknown[]) => updateSubaccount(...a),
}));

const { checkPayoutAccount, connectPayoutAccount } = await import("@/app/dashboard/payments/actions");

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const ACCOUNT = "0123456789";

describe("payout account onboarding", () => {
  beforeEach(() => {
    rateOk = true;
    fake = createFakeDb({ "creator_payment_methods:select": { data: { paystack_subaccount_code: null, subaccount_status: "none" } } });
    resolveAccount.mockReset().mockResolvedValue({ account_number: ACCOUNT, account_name: "BEULAH UDE" });
    createSubaccount.mockReset().mockResolvedValue({ subaccount_code: "ACCT_new123" });
    updateSubaccount.mockReset().mockResolvedValue({ subaccount_code: "ACCT_old999" });
  });

  it("step 1 shows the account name Paystack resolved", async () => {
    const r = await checkPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: ACCOUNT }));
    expect(r).toMatchObject({ step: "confirm", accountName: "BEULAH UDE", bankName: "Access Bank" });
  });

  it("rejects malformed account numbers and unknown banks", async () => {
    expect((await checkPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: "12345" }))).step).toBe("idle");
    expect((await checkPayoutAccount({ step: "idle" }, form({ bank_code: "999", account_number: ACCOUNT }))).step).toBe("idle");
    expect(resolveAccount).not.toHaveBeenCalled();
  });

  it("is rate-limited per user to stop account-name lookups", async () => {
    rateOk = false;
    const r = await checkPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: ACCOUNT }));
    expect(r).toMatchObject({ step: "idle", error: expect.stringMatching(/Too many/) });
    expect(resolveAccount).not.toHaveBeenCalled();
  });

  it("step 2 creates a 10% subaccount and stores only the last 4 digits", async () => {
    const r = await connectPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: ACCOUNT, confirmed_account_name: "BEULAH UDE" }));
    expect(r.step).toBe("done");
    expect(createSubaccount.mock.calls[0]![0]).toMatchObject({ bankCode: "044", accountNumber: ACCOUNT, percentageCharge: 10 });
    const update = fake.calls.find((c) => c.table === "creator_payment_methods" && c.op === "update")!.payload as Record<string, unknown>;
    expect(update).toMatchObject({ paystack_subaccount_code: "ACCT_new123", subaccount_status: "verified", settlement_account_last4: "6789", platform_percentage: 10 });
    expect(JSON.stringify(fake.calls)).not.toContain(ACCOUNT); // full number never written to our database
  });

  it("re-checks the name on the server instead of trusting the browser", async () => {
    resolveAccount.mockResolvedValue({ account_number: ACCOUNT, account_name: "SOMEONE ELSE" });
    const r = await connectPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: ACCOUNT, confirmed_account_name: "BEULAH UDE" }));
    expect(r.step).toBe("idle");
    expect(createSubaccount).not.toHaveBeenCalled();
  });

  it("updates the existing subaccount when the creator changes banks", async () => {
    fake = createFakeDb({ "creator_payment_methods:select": { data: { paystack_subaccount_code: "ACCT_old999", subaccount_status: "verified" } } });
    await connectPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: ACCOUNT, confirmed_account_name: "beulah  ude" }));
    expect(updateSubaccount).toHaveBeenCalledWith("ACCT_old999", expect.objectContaining({ accountNumber: ACCOUNT }));
    expect(createSubaccount).not.toHaveBeenCalled();
    expect(fake.calls.some((c) => c.table === "audit_log" && JSON.stringify(c.payload).includes("payout_account_changed"))).toBe(true);
  });

  it("refuses when an admin has paused the payout account", async () => {
    fake = createFakeDb({ "creator_payment_methods:select": { data: { paystack_subaccount_code: "ACCT_old999", subaccount_status: "rejected" } } });
    const r = await connectPayoutAccount({ step: "idle" }, form({ bank_code: "044", account_number: ACCOUNT, confirmed_account_name: "BEULAH UDE" }));
    expect(r.step).toBe("idle");
    expect(updateSubaccount).not.toHaveBeenCalled();
  });
});
