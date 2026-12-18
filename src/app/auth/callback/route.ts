import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/dashboard";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const loginUrl = new URL("/auth", url.origin);

      loginUrl.searchParams.set("verified", "true");
      loginUrl.searchParams.set("next", "/dashboard");

      return NextResponse.redirect(loginUrl);
    }
  }
  return NextResponse.redirect(new URL("/auth?error=link", url.origin));
}
