import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";

export async function getUser() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser(); // validates the JWT with Supabase
  return { supabase, user: data.user };
}

export async function requireUser() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/auth");
  return { supabase, user };
}

/** Checks admin_roles server-side with the service role. Never trusts client input. */
export async function isAdmin(userId: string): Promise<boolean> {
  const { data, error } = await createServiceClient()
    .from("admin_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  return !error && !!data;
}

export async function requireAdmin() {
  const { supabase, user } = await requireUser();
  if (!(await isAdmin(user.id))) redirect("/dashboard");
  return { supabase, user };
}
