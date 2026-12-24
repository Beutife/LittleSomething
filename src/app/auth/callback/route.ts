// import { NextResponse } from "next/server";
// import { createSupabaseServerClient } from "@/lib/supabase/server";

// export async function GET(request: Request) {
//   const url = new URL(request.url);
//   const code = url.searchParams.get("code");
//   const nextParam = url.searchParams.get("next") ?? "/dashboard";
//   const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
//   if (code) {
//     const supabase = await createSupabaseServerClient();
//     const { error } = await supabase.auth.exchangeCodeForSession(code);
//     if (!error) {
//       const loginUrl = new URL("/auth", url.origin);

//       loginUrl.searchParams.set("verified", "true");
//       loginUrl.searchParams.set("next", "/dashboard");

//       return NextResponse.redirect(loginUrl);
//     }
//   }
//   return NextResponse.redirect(new URL("/auth?error=link", url.origin));
// }


import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");

  if (!code) {
    console.error("[Auth Callback] Missing authorization code.");

    return NextResponse.redirect(
      new URL("/auth?error=missing_code", url.origin)
    );
  }

  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("[Auth Callback] Code exchange failed:", error.message);

    return NextResponse.redirect(
      new URL("/auth?error=callback_failed", url.origin)
    );
  }

  // Clear only the newly created local session.
  const { error: signOutError } = await supabase.auth.signOut({
    scope: "local",
  });

  if (signOutError) {
    console.error("[Auth Callback] Sign-out failed:", signOutError.message);
  }

  return NextResponse.redirect(
    new URL("/auth?verified=true", url.origin)
  );
}