
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function CheckEmailPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setEmail(
        window.sessionStorage.getItem("littlesomething_pending_email") ?? ""
      );
    } catch {
      // Session storage may be unavailable in some browser environments.
    }
  }, []);

  async function resendEmail() {
    setError("");
    setMessage("");

    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }

    setBusy(true);

    try {
      const { createSupabaseBrowserClient } = await import(
        "@/lib/supabase/browser"
      );

      const supabase = createSupabaseBrowserClient();

      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) throw error;

      setMessage(
        "A new confirmation email has been sent. Please check your inbox."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to resend confirmation email."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="card w-full max-w-md space-y-5 text-center">
        <div className="text-5xl">💌</div>

        <h1 className="text-2xl font-extrabold text-plum">
          Check your inbox!
        </h1>

        <p className="text-sm text-ink-muted">
          Your LittleSomething page is almost ready. We've sent you a
          confirmation email. Click the link inside to verify your email
          address.
        </p>

        <div className="space-y-2 text-left">
          <label htmlFor="email" className="text-sm font-semibold">
            Email address
          </label>

          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="input w-full"
            placeholder="you@example.com"
          />
        </div>

        {message && (
          <p role="status" className="text-sm text-green-700">
            {message}
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={resendEmail}
          disabled={busy}
          className="w-full rounded-full bg-plum px-5 py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Sending..." : "Resend confirmation email"}
        </button>

        <p className="text-xs text-ink-muted">
          Check your spam or junk folder if you can't find the email.
        </p>

        <Link
          href="/auth"
          className="block text-sm font-semibold text-plum underline"
        >
          Back to login
        </Link>
      </div>
    </main>
  );
}
