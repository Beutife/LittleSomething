import { describe, expect, it } from "vitest";
import { formatNaira, isValidGiftAmountKobo, nairaToKobo, progressPercent } from "@/lib/money";
import { estimatePaystackLocalFeeKobo, normalisePercent, platformFeeKobo, splitBreakdown } from "@/lib/fees";

describe("nairaToKobo", () => {
  it.each([
    [100, 10_000], [0.1, 10], ["1,500", 150_000], ["₦2,000", 200_000], ["1500.5", 150_050], ["1500.05", 150_005], [" 500 ", 50_000],
  ])("converts %s", (input, kobo) => expect(nairaToKobo(input)).toBe(kobo));

  it("avoids floating point drift", () => {
    expect(nairaToKobo(0.1 + 0.2)).toBe(30);
    expect(nairaToKobo(19.99)).toBe(1999);
  });

  it.each(["abc", "-5", "1.234", "", "1e5", "NaN", "12.3.4"])("rejects %s", (input) => expect(nairaToKobo(input)).toBeNull());
  it("rejects negative and non-finite numbers", () => {
    expect(nairaToKobo(-1)).toBeNull();
    expect(nairaToKobo(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("gift bounds and formatting", () => {
  it("enforces ₦100 minimum", () => {
    expect(isValidGiftAmountKobo(9_999)).toBe(false);
    expect(isValidGiftAmountKobo(10_000)).toBe(true);
    expect(isValidGiftAmountKobo(10_000.5)).toBe(false);
  });
  it("formats naira", () => {
    expect(formatNaira(500_000)).toBe("₦5,000");
    expect(formatNaira(150_050)).toBe("₦1,500.50");
  });
  it("caps progress at 100%", () => {
    expect(progressPercent(60, 100)).toBe(60);
    expect(progressPercent(500, 100)).toBe(100);
    expect(progressPercent(10, 0)).toBe(0);
  });
});

describe("Paystack fee estimate", () => {
  it("waives the ₦100 flat fee under ₦2,500", () => expect(estimatePaystackLocalFeeKobo(100_000)).toBe(1_500));
  it("adds ₦100 at ₦2,500 and above", () => expect(estimatePaystackLocalFeeKobo(250_000)).toBe(3_750 + 10_000));
  it("caps at ₦2,000", () => expect(estimatePaystackLocalFeeKobo(50_000_000)).toBe(200_000));
});

describe("90/10 split", () => {
  it("visitor pays exactly the gift; creator gets 90%, LittleSomething 10%", () => {
    const b = splitBreakdown(1_000_000, 10); // ₦10,000
    expect(b.visitorPaysKobo).toBe(1_000_000);
    expect(b.creatorReceivesKobo).toBe(900_000);
    expect(b.platformFeeKobo).toBe(100_000);
    expect(b.creatorReceivesKobo + b.platformFeeKobo).toBe(b.visitorPaysKobo);
  });
  it("rounds in the creator's favour", () => {
    expect(platformFeeKobo(10_005, 10)).toBe(1_000);
    expect(splitBreakdown(10_005, 10).creatorReceivesKobo).toBe(9_005);
  });
  it("LittleSomething's 10% always covers Paystack's local fee, so creators get a clean 90%", () => {
    for (let naira = 100; naira <= 5_000_000; naira = Math.ceil(naira * 1.07)) {
      const b = splitBreakdown(naira * 100, 10);
      expect(b.estimatedPlatformNetKobo, `₦${naira}`).toBeGreaterThanOrEqual(0);
    }
  });
  it("falls back to 10% for invalid configuration", () => {
    expect(normalisePercent("abc")).toBe(10);
    expect(normalisePercent("75")).toBe(10);
    expect(normalisePercent("7.5")).toBe(7.5);
  });
  it("free mode: LittleSomething takes nothing and the creator's share pays Paystack's fee", () => {
    const b = splitBreakdown(1_000_000, 0); // ₦10,000
    expect(b.bearer).toBe("subaccount");
    expect(b.platformFeeKobo).toBe(0);
    expect(b.estimatedPaystackFeeKobo).toBe(25_000); // 1.5% + ₦100
    expect(b.creatorReceivesKobo).toBe(975_000);
    expect(splitBreakdown(1_000_000, 10).bearer).toBe("account");
  });
});
