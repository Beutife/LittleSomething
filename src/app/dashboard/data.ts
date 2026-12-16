import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth";

export const getDashboardContext = cache(async () => {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: celebration }, { data: payment }, { data: adminRole }] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name, avatar_url, bio, social_links, is_suspended, suspension_reason").eq("id", user.id).single(),
    supabase.from("celebrations").select("id, type, title, description, celebration_date, theme, is_published, is_suspended, suspension_reason").eq("owner_id", user.id).maybeSingle(),
    supabase.from("creator_payment_methods").select("paystack_payment_link, paystack_subaccount_code, subaccount_status, settlement_bank_name, settlement_account_last4, settlement_account_name, transfer_bank_name, transfer_account_number, transfer_account_name").eq("owner_id", user.id).maybeSingle(),
    supabase.from("admin_roles").select("role").eq("user_id", user.id).maybeSingle(),
  ]);
  return { supabase, user, profile, celebration, payment, isAdmin: !!adminRole };
});
