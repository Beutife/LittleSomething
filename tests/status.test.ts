import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONFIRMED_STATUSES, GIFT_STATUSES, canTransition, isConfirmed, type GiftStatus } from "@/lib/payments/status";
import { choosePaymentMode, type CreatorPaymentMethod } from "@/lib/payments/mode";

describe("gift status machine", () => {
  it("only verified and creator_confirmed count as received", () => {
    expect([...CONFIRMED_STATUSES].sort()).toEqual(["creator_confirmed", "verified"]);
    for (const s of ["pending", "failed", "abandoned", "awaiting_external", "externally_reported", "creator_rejected"] as GiftStatus[]) {
      expect(isConfirmed(s)).toBe(false);
    }
  });
  it("treats confirmed statuses as terminal", () => {
    for (const to of GIFT_STATUSES.filter((s) => s !== "verified")) expect(canTransition("verified", to)).toBe(false);
    for (const to of GIFT_STATUSES.filter((s) => s !== "creator_confirmed")) expect(canTransition("creator_confirmed", to)).toBe(false);
  });
  it("a visitor's report cannot make a gift received", () => {
    expect(canTransition("awaiting_external", "verified")).toBe(false);
    expect(canTransition("externally_reported", "verified")).toBe(false);
  });

  it("matches the SQL state machine exactly", () => {
    const sql = readFileSync(path.join(__dirname, "../supabase/migrations/20261207000002_functions.sql"), "utf8");
    const rows = [...sql.matchAll(/when '(\w+)'\s+then to_status in \(([^)]*)\)/g)];
    const sqlMap = new Map(rows.map((m) => [m[1]!, m[2]!.match(/'(\w+)'/g)!.map((x) => x.slice(1, -1))]));
    for (const from of GIFT_STATUSES) {
      for (const to of GIFT_STATUSES) {
        const sqlAllows = from === to || (sqlMap.get(from) ?? []).includes(to);
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(sqlAllows);
      }
    }
  });
});

describe("choosePaymentMode", () => {
  const connected: CreatorPaymentMethod = { paystack_payment_link: null, paystack_subaccount_code: "ACCT_1", subaccount_status: "verified" };
  it("uses Popup + split when the payout account is connected and split is live", () => {
    expect(choosePaymentMode({ creatorLinks: false, platformSplit: true }, connected)).toBe("platform_split");
  });
  it("keeps gifts closed while split payments are not approved", () => {
    expect(choosePaymentMode({ creatorLinks: false, platformSplit: false }, connected)).toBeNull();
  });
  it("never pays into an unverified or paused payout account", () => {
    expect(choosePaymentMode({ creatorLinks: false, platformSplit: true }, { ...connected, subaccount_status: "pending_review" })).toBeNull();
    expect(choosePaymentMode({ creatorLinks: false, platformSplit: true }, { ...connected, subaccount_status: "rejected" })).toBeNull();
    expect(choosePaymentMode({ creatorLinks: false, platformSplit: true }, { ...connected, paystack_subaccount_code: null })).toBeNull();
  });
  it("uses a personal link only as an explicitly enabled fallback", () => {
    const linkOnly = { paystack_payment_link: "https://paystack.com/pay/x", paystack_subaccount_code: null, subaccount_status: "none" as const };
    expect(choosePaymentMode({ creatorLinks: false, platformSplit: true }, linkOnly)).toBeNull();
    expect(choosePaymentMode({ creatorLinks: true, platformSplit: true }, linkOnly)).toBe("creator_link");
    expect(choosePaymentMode({ creatorLinks: true, platformSplit: true }, { ...connected, paystack_payment_link: "https://paystack.com/pay/x" })).toBe("platform_split");
  });
  it("prefers direct bank transfer when the creator has added bank details", () => {
    const withBank = { ...connected, transfer_bank_name: "OPay", transfer_account_number: "8031234567", transfer_account_name: "BEULAH UDE" };
    expect(choosePaymentMode({ bankTransfers: true, creatorLinks: false, platformSplit: true }, withBank)).toBe("bank_transfer");
    expect(choosePaymentMode({ bankTransfers: false, creatorLinks: false, platformSplit: true }, withBank)).toBe("platform_split");
    expect(choosePaymentMode({ bankTransfers: true, creatorLinks: false, platformSplit: false }, { ...withBank, transfer_account_number: null })).toBeNull();
  });
  it("returns null without a payment method row", () => {
    expect(choosePaymentMode({ creatorLinks: true, platformSplit: true }, null)).toBeNull();
  });
});
