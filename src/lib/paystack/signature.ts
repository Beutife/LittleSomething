import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paystack signs webhook bodies with HMAC-SHA512 using your secret key and
 * sends the hex digest in the `x-paystack-signature` header. The raw request
 * body must be used — never a re-serialised JSON object.
 */
export function computePaystackSignature(rawBody: string, secret: string): string {
  return createHmac("sha512", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyPaystackSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !signatureHeader) return false;
  if (!/^[a-f0-9]{128}$/i.test(signatureHeader)) return false;
  const expected = Buffer.from(computePaystackSignature(rawBody, secret), "hex");
  const received = Buffer.from(signatureHeader, "hex");
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
