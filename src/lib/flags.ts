import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";

export interface PaymentFlags {
  /** Direct bank transfer to the creator's own account (on by default). */
  bankTransfers: boolean;
  creatorLinks: boolean;
  /**
   * True only if the admin flag is on AND either the server is approved for live
   * split payments or it is using a Paystack TEST key (no real money moves).
   */
  platformSplit: boolean;
}

export async function getPaymentFlags(): Promise<PaymentFlags> {
  const { data } = await createServiceClient().from("feature_flags").select("key, enabled");
  const map = new Map((data ?? []).map((r: { key: string; enabled: boolean }) => [r.key, r.enabled]));
  const env = getServerEnv();
  return {
    bankTransfers: map.get("bank_transfers") === true,
    creatorLinks: map.get("creator_payment_links") === true,
    platformSplit: map.get("platform_split_payments") === true && splitAllowedByServer(env),
  };
}

export function splitAllowedByServer(env: { PAYSTACK_SECRET_KEY: string; SPLIT_PAYMENTS_APPROVED: boolean; PAYSTACK_TEST_MODE: boolean }) {
  return !!env.PAYSTACK_SECRET_KEY && (env.SPLIT_PAYMENTS_APPROVED || env.PAYSTACK_TEST_MODE);
}
