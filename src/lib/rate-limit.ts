import "server-only";
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { sha256 } from "@/lib/tokens";

export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return sha256(`${getServerEnv().RATE_LIMIT_SALT}:${ip}`).slice(0, 32);
}

/** Returns true when the request is allowed. Fails closed if the limiter errors. */
export async function rateLimit(bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const key = `${bucket}:${await clientIpHash()}`;
  const { data, error } = await createServiceClient().rpc("check_rate_limit", {
    p_key: key,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("rate limit error", error.message);
    return false;
  }
  return data === true;
}
