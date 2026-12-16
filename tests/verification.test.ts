import { describe, expect, it } from "vitest";
import { evaluateVerification, type ExpectedPayment } from "@/lib/paystack/verify";
import { planPaymentSync } from "@/lib/payments/plan";

const expected: ExpectedPayment = { reference: "LS_abcdefghijklmnop1234", amountKobo: 250_000, currency: "NGN", subaccountCode: "ACCT_creator1" };
const ok = { status: "success", reference: expected.reference, amount: 250_000, currency: "NGN", subaccount: { subaccount_code: "ACCT_creator1" }, id: 99, fees: 13_750, channel: "card" };

describe("evaluateVerification", () => {
  it("verifies only a full match", () => expect(evaluateVerification(expected, ok).kind).toBe("verified"));
  it("flags amount mismatch (e.g. tampered amount)", () => expect(evaluateVerification(expected, { ...ok, amount: 25_000 }).kind).toBe("mismatch"));
  it("does not accept amounts given as strings", () => expect(evaluateVerification(expected, { ...ok, amount: "250000" as unknown as number }).kind).toBe("mismatch"));
  it("flags currency mismatch", () => expect(evaluateVerification(expected, { ...ok, currency: "USD" }).kind).toBe("mismatch"));
  it("flags reference mismatch", () => expect(evaluateVerification(expected, { ...ok, reference: "LS_someoneelse000000000" }).kind).toBe("mismatch"));
  it("flags wrong or missing recipient subaccount", () => {
    expect(evaluateVerification(expected, { ...ok, subaccount: { subaccount_code: "ACCT_attacker" } }).kind).toBe("mismatch");
    expect(evaluateVerification(expected, { ...ok, subaccount: null }).kind).toBe("mismatch");
  });
  it("maps failed, reversed, abandoned and in-progress statuses", () => {
    expect(evaluateVerification(expected, { ...ok, status: "failed" }).kind).toBe("failed");
    expect(evaluateVerification(expected, { ...ok, status: "reversed" }).kind).toBe("failed");
    expect(evaluateVerification(expected, { ...ok, status: "abandoned" }).kind).toBe("abandoned");
    for (const s of ["ongoing", "pending", "processing", "queued", "weird"]) {
      expect(evaluateVerification(expected, { ...ok, status: s }).kind).toBe("pending");
    }
    expect(evaluateVerification(expected, null).kind).toBe("pending");
  });
});

describe("planPaymentSync", () => {
  const record = { reference: expected.reference, expected_amount_kobo: 250_000, expected_currency: "NGN", expected_subaccount: "ACCT_creator1" };

  it("moves a pending gift to verified", () => {
    const plan = planPaymentSync(record, "pending", ok);
    expect(plan.gift?.to).toBe("verified");
    expect(plan.gift?.onlyFrom.sort()).toEqual(["abandoned", "failed", "pending"]);
    expect(plan.record.status).toBe("success");
    expect(plan.record.verified).toBe(true);
  });
  it("is idempotent: an already-verified gift is not touched again", () => {
    expect(planPaymentSync(record, "verified", ok).gift).toBeNull();
  });
  it("never downgrades a verified gift on a later failure event", () => {
    expect(planPaymentSync(record, "verified", { ...ok, status: "failed" }).gift).toBeNull();
  });
  it("marks mismatches failed and flags them for admin review", () => {
    const plan = planPaymentSync(record, "pending", { ...ok, amount: 100 });
    expect(plan.gift?.to).toBe("failed");
    expect(plan.record.needs_review).toBe(true);
    expect(plan.record.verified).toBe(false);
  });
  it("leaves a gift pending while Paystack is still processing", () => {
    expect(planPaymentSync(record, "pending", { ...ok, status: "ongoing" }).gift).toBeNull();
  });
  it("recovers an abandoned checkout that later succeeds", () => {
    expect(planPaymentSync(record, "abandoned", ok).gift?.to).toBe("verified");
  });
  it("can never verify a payment-link gift through Paystack sync", () => {
    expect(planPaymentSync(record, "awaiting_external", ok).gift).toBeNull();
    expect(planPaymentSync(record, "externally_reported", ok).gift).toBeNull();
  });
});
