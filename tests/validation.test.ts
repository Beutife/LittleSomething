import { describe, expect, it } from "vitest";
import { giftRequestSchema, looksAutomated, noteRequestSchema, paystackLinkSchema, profileSchema, validateUpload } from "@/lib/validation";

const base = { username: "beulah", kind: "gift", amount: "1000", started_at: Date.now() - 10_000 };

describe("giftRequestSchema", () => {
  it("converts naira to kobo on the server", () => {
    const r = giftRequestSchema.parse(base);
    expect(r.amount).toBe(100_000);
  });
  it("rejects amounts below ₦100 and above the cap", () => {
    expect(giftRequestSchema.safeParse({ ...base, amount: "99.99" }).success).toBe(false);
    expect(giftRequestSchema.safeParse({ ...base, amount: "10000001" }).success).toBe(false);
    expect(giftRequestSchema.safeParse({ ...base, amount: "-500" }).success).toBe(false);
  });
  it("requires a target for wishlist/goal gifts and forbids one otherwise", () => {
    expect(giftRequestSchema.safeParse({ ...base, kind: "wishlist" }).success).toBe(false);
    expect(giftRequestSchema.safeParse({ ...base, kind: "gift", target_id: crypto.randomUUID() }).success).toBe(false);
    expect(giftRequestSchema.safeParse({ ...base, kind: "goal", target_id: crypto.randomUUID() }).success).toBe(true);
  });
  it("rejects a filled honeypot", () => {
    expect(giftRequestSchema.safeParse({ ...base, website: "http://spam" }).success).toBe(false);
  });
  it("ignores unknown fields such as a client-supplied status or recipient", () => {
    const r = giftRequestSchema.parse({ ...base, status: "verified", recipient_id: "x", amount_kobo: 1 }) as Record<string, unknown>;
    expect(r.status).toBeUndefined();
    expect(r.recipient_id).toBeUndefined();
    expect(r.amount_kobo).toBeUndefined();
  });
});

describe("notes and profiles", () => {
  it("limits links in notes", () => {
    const n = { username: "beulah", body: "hi http://a.com http://b.com", visibility: "public", started_at: 1 };
    expect(noteRequestSchema.safeParse(n).success).toBe(false);
  });
  it("rejects reserved and malformed usernames", () => {
    const p = { display_name: "B" };
    expect(profileSchema.safeParse({ ...p, username: "admin" }).success).toBe(false);
    expect(profileSchema.safeParse({ ...p, username: "ab" }).success).toBe(false);
    expect(profileSchema.safeParse({ ...p, username: "bad name" }).success).toBe(false);
    expect(profileSchema.parse({ ...p, username: "Beulah_22" }).username).toBe("beulah_22");
  });
});

describe("paystackLinkSchema", () => {
  it.each(["https://paystack.com/pay/beulah-bday", "https://paystack.shop/beulah"])("accepts %s", (u) =>
    expect(paystackLinkSchema.safeParse(u).success).toBe(true));
  it.each([
    "http://paystack.com/pay/x",
    "https://paystack.com.evil.ng/pay/x",
    "https://evil.ng/?r=https://paystack.com/pay/x",
    "https://paystack.com/pay/x?next=javascript:alert(1)",
    "javascript:alert(1)",
  ])("rejects %s", (u) => expect(paystackLinkSchema.safeParse(u).success).toBe(false));
});

describe("uploads and bot checks", () => {
  it("restricts type and size", () => {
    expect(validateUpload({ type: "image/png", size: 1000 })).toBeNull();
    expect(validateUpload({ type: "image/svg+xml", size: 1000 })).not.toBeNull();
    expect(validateUpload({ type: "image/jpeg", size: 3 * 1024 * 1024 })).not.toBeNull();
  });
  it("flags instant submissions", () => {
    const now = Date.now();
    expect(looksAutomated(now - 500, now)).toBe(true);
    expect(looksAutomated(now - 5_000, now)).toBe(false);
  });
});
