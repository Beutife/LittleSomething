"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Alert, Button, Field } from "@/components/ui";

export function AuthForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">(params.get("mode") === "signup" ? "signup" : "login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => {
  const authError = params.get("error");

  if (authError === "link") {
    return "Your confirmation link is invalid or has expired. Please request a new one.";
  }

  if (authError === "callback_failed") {
    return "We couldn't complete email verification. Please contact support if this continues.";
  }

  if (authError === "missing_code") {
    return "The verification link is incomplete. Please request a new one.";
  }

  return null;
});
  const [notice, setNotice] = useState<string | null>(
  params.get("verified") === "true"
    ? "Email verified successfully! You can now log in."
    : null
);

  const next = (() => {
    const n = params.get("next") ?? "/dashboard";
    return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
  })();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("display_name") ?? "").trim();

    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Your password needs at least 8 characters.");
    if (mode === "signup" && (name.length < 1 || name.length > 60)) return setError("Tell us your name (up to 60 characters).");

    setBusy(true);
    const supabase = createSupabaseBrowserClient();
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        if (!data.session) {
        sessionStorage.setItem("littlesomething_pending_email", email);
        router.push("/auth/check-email");
        return;
      }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      router.replace(next);
      router.refresh();
    } catch (err) {
      const msg = (err as Error).message || "Something went wrong";
      setError(/invalid login/i.test(msg) ? "Email or password is incorrect." : msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-5">
      <div className="grid grid-cols-2 rounded-full bg-cream-100 p-1" role="tablist" aria-label="Choose">
        {(["login", "signup"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null); setNotice(null); }}
            className={`rounded-full py-2 text-sm font-semibold transition ${mode === m ? "bg-white text-plum shadow-sm" : "text-ink-muted"}`}>
            {m === "login" ? "Log in" : "Sign up"}
          </button>
        ))}
      </div>
      <div>
        <h1 className="text-2xl font-extrabold text-plum">{mode === "login" ? "Welcome back 👋" : "Create your page 🎉"}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {mode === "login" ? "Log in to manage your celebration page." : "It takes about two minutes. No payment needed."}
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {mode === "signup" && (
          <Field label="Your name" name="display_name">
            <input id="display_name" name="display_name" className="input" autoComplete="name" maxLength={60} required />
          </Field>
        )}
        <Field label="Email" name="email">
          <input id="email" name="email" type="email" className="input" autoComplete="email" required />
        </Field>
        <Field label="Password" name="password" hint={mode === "signup" ? "At least 8 characters" : undefined}>
          <input id="password" name="password" type="password" className="input" minLength={8} required
            autoComplete={mode === "signup" ? "new-password" : "current-password"} />
        </Field>
        <Button type="submit" className="w-full" disabled={busy} aria-busy={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
        </Button>
      </form>
      {mode === "signup" && (
        <p className="text-center text-xs text-ink-muted">
          By signing up you agree to our <a href="/terms" className="underline">Terms</a> and <a href="/privacy" className="underline">Privacy Policy</a>.
        </p>
      )}
    </div>
  );
}
