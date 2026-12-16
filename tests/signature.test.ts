import { describe, expect, it } from "vitest";
import { computePaystackSignature, verifyPaystackSignature } from "@/lib/paystack/signature";

const secret = "sk_test_abc123";
const body = JSON.stringify({ event: "charge.success", data: { reference: "LS_abcdefghijklmnop1234", amount: 100000 } });

describe("verifyPaystackSignature", () => {
  it("accepts a correct HMAC-SHA512 signature", () => {
    expect(verifyPaystackSignature(body, computePaystackSignature(body, secret), secret)).toBe(true);
  });
  it("rejects a tampered body", () => {
    const sig = computePaystackSignature(body, secret);
    expect(verifyPaystackSignature(body.replace("100000", "999999"), sig, secret)).toBe(false);
  });
  it("rejects a signature made with another key", () => {
    expect(verifyPaystackSignature(body, computePaystackSignature(body, "sk_test_other"), secret)).toBe(false);
  });
  it("rejects missing header, missing secret and malformed signatures", () => {
    expect(verifyPaystackSignature(body, null, secret)).toBe(false);
    expect(verifyPaystackSignature(body, computePaystackSignature(body, secret), "")).toBe(false);
    expect(verifyPaystackSignature(body, "not-hex", secret)).toBe(false);
    expect(verifyPaystackSignature(body, "ab".repeat(32), secret)).toBe(false); // SHA-256 length
  });
  it("is sensitive to re-serialisation (raw body must be used)", () => {
    const sig = computePaystackSignature(body, secret);
    expect(verifyPaystackSignature(JSON.stringify(JSON.parse(body), null, 2), sig, secret)).toBe(false);
  });
});
