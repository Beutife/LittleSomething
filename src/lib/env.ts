import "server-only";
import { normalisePercent } from "@/lib/fees";

/** Server-only configuration. Never import this from a client component. */
export function getServerEnv() {
  return {
    SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY ?? "",
    SITE_URL: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    RATE_LIMIT_SALT: process.env.RATE_LIMIT_SALT ?? "",
    /** LittleSomething's share of each gift, in percent (default 10). */
    PLATFORM_FEE_PERCENT: normalisePercent(process.env.PLATFORM_FEE_PERCENT ?? "10"),
    SPLIT_PAYMENTS_APPROVED: process.env.PAYSTACK_SPLIT_PAYMENTS_APPROVED === "true",
    /** Test keys move no real money, so split payments may run before Paystack's live approval. */
    PAYSTACK_TEST_MODE: (process.env.PAYSTACK_SECRET_KEY ?? "").startsWith("sk_test_"),
  };
}
