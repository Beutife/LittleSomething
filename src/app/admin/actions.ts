"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";

export type AdminResult = { ok?: boolean; message?: string };

async function audit(actorId: string, action: string, targetType: string, targetId: string, details: object = {}) {
  await createServiceClient().from("audit_log").insert({ actor_id: actorId, action, target_type: targetType, target_id: targetId, details });
}

const uuid = z.string().uuid();
const reason = z.string().trim().max(300).optional();

export async function setCelebrationSuspended(id: string, suspended: boolean, why?: string): Promise<AdminResult> {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success || !reason.safeParse(why).success) return { message: "Invalid input" };
  const { error } = await createServiceClient()
    .from("celebrations")
    .update({ is_suspended: suspended, suspension_reason: suspended ? why || "Suspended by moderator" : null })
    .eq("id", id);
  if (error) return { message: error.message };
  await audit(user.id, suspended ? "suspend_celebration" : "restore_celebration", "celebration", id, { why });
  revalidatePath("/admin");
  return { ok: true };
}

export async function setProfileSuspended(id: string, suspended: boolean, why?: string): Promise<AdminResult> {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success || !reason.safeParse(why).success) return { message: "Invalid input" };
  if (id === user.id) return { message: "You cannot suspend yourself" };
  const { error } = await createServiceClient()
    .from("profiles")
    .update({ is_suspended: suspended, suspension_reason: suspended ? why || "Suspended by moderator" : null })
    .eq("id", id);
  if (error) return { message: error.message };
  await audit(user.id, suspended ? "suspend_user" : "restore_user", "profile", id, { why });
  revalidatePath("/admin");
  return { ok: true };
}

export async function setMessageModeration(id: string, hidden: boolean): Promise<AdminResult> {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success) return { message: "Invalid input" };
  const { error } = await createServiceClient()
    .from("messages")
    .update({ moderation_status: hidden ? "hidden_by_admin" : "visible" })
    .eq("id", id);
  if (error) return { message: error.message };
  await audit(user.id, hidden ? "hide_message" : "restore_message", "message", id);
  revalidatePath("/admin");
  return { ok: true };
}

export async function setReportStatus(id: string, status: "reviewing" | "resolved" | "dismissed"): Promise<AdminResult> {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success || !["reviewing", "resolved", "dismissed"].includes(status)) return { message: "Invalid input" };
  const done = status !== "reviewing";
  const { error } = await createServiceClient()
    .from("reports")
    .update({ status, resolved_by: done ? user.id : null, resolved_at: done ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { message: error.message };
  await audit(user.id, `report_${status}`, "report", id);
  revalidatePath("/admin");
  return { ok: true };
}

export async function setFeatureFlag(key: string, enabled: boolean): Promise<AdminResult> {
  const { user } = await requireAdmin();
  if (!["creator_payment_links", "platform_split_payments"].includes(key)) return { message: "Unknown flag" };
  if (key === "platform_split_payments" && enabled) {
    const env = getServerEnv();
    const { splitAllowedByServer } = await import("@/lib/flags");
    if (!splitAllowedByServer(env)) {
      return {
        message:
          "Live split payments stay off until Paystack approves your split setup and the server has PAYSTACK_SPLIT_PAYMENTS_APPROVED=true. (With an sk_test_ key you can test them now.)",
      };
    }
  }
  const { error } = await createServiceClient()
    .from("feature_flags")
    .update({ enabled, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq("key", key);
  if (error) return { message: error.message };
  await audit(user.id, "set_flag", "feature_flag", key, { enabled });
  revalidatePath("/admin");
  return { ok: true };
}

/**
 * Pause or restore a creator's payout account (e.g. suspected fraud).
 * Pausing also deactivates the subaccount at Paystack so no new split can reach it.
 */
export async function setPayoutStatus(ownerId: string, status: "verified" | "rejected"): Promise<AdminResult> {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(ownerId).success || !["verified", "rejected"].includes(status)) return { message: "Invalid input" };
  const db = createServiceClient();
  const { data: m } = await db
    .from("creator_payment_methods")
    .select("paystack_subaccount_code")
    .eq("owner_id", ownerId)
    .single();
  if (!m?.paystack_subaccount_code) return { message: "This creator has no payout account" };
  const { data: profile } = await db.from("profiles").select("display_name").eq("id", ownerId).maybeSingle();
  try {
    const { setSubaccountActive } = await import("@/lib/paystack/client");
    const name = (profile?.display_name as string | undefined) ?? "Creator";
    await setSubaccountActive(m.paystack_subaccount_code, `${name} (LittleSomething)`, status === "verified");
  } catch (e) {
    return { message: `Paystack update failed: ${(e as Error).message}` };
  }
  const { error } = await db.from("creator_payment_methods").update({ subaccount_status: status }).eq("owner_id", ownerId);
  if (error) return { message: error.message };
  await audit(user.id, status === "rejected" ? "pause_payouts" : "restore_payouts", "profile", ownerId);
  revalidatePath("/admin");
  return { ok: true };
}

const legalSchema = z.object({
  slug: z.enum(["terms", "privacy"]),
  title: z.string().trim().min(3).max(100),
  body: z.string().trim().min(20).max(50_000),
});

export async function saveLegalPage(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { user } = await requireAdmin();
  const parsed = legalSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { message: parsed.error.issues[0]?.message };
  const { error } = await createServiceClient()
    .from("legal_pages")
    .update({ title: parsed.data.title, body: parsed.data.body, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq("slug", parsed.data.slug);
  if (error) return { message: error.message };
  await audit(user.id, "edit_legal", "legal_page", parsed.data.slug);
  revalidatePath(`/${parsed.data.slug}`);
  return { ok: true, message: "Saved" };
}

export async function recheckPayment(reference: string): Promise<AdminResult> {
  await requireAdmin();
  if (!/^LS_[A-Za-z0-9]{16,40}$/.test(reference)) return { message: "Invalid reference" };
  const { syncPaystackPayment } = await import("@/lib/payments/sync");
  const r = await syncPaystackPayment(reference);
  revalidatePath("/admin");
  return r.ok ? { ok: true, message: `Status: ${r.giftStatus}` } : { message: r.error };
}
