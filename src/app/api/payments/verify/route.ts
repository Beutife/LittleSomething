import { z } from "zod";
import { fail, isSameOrigin, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { syncPaystackPayment } from "@/lib/payments/sync";

export const dynamic = "force-dynamic";

const schema = z.object({ reference: z.string().regex(/^LS_[A-Za-z0-9]{16,40}$/) });

/**
 * Called by the browser after Paystack Popup reports success. The popup's
 * message is NOT trusted: this asks Paystack server-to-server and applies the
 * result (idempotently). Returns only the gift status.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail("Forbidden", 403);
  if (!(await rateLimit("verify", 40, 600))) return fail("Too many checks. Please wait a moment.", 429);
  let body: unknown;
  try {
    body = await readJson(req, 500);
  } catch {
    return fail("Invalid request", 400);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("Invalid reference", 422);

  const result = await syncPaystackPayment(parsed.data.reference);
  if (!result.ok) {
    return result.error === "not_found" ? fail("Payment not found", 404) : fail("Could not reach Paystack", 503);
  }
  return json({ ok: true, status: result.giftStatus });
}
