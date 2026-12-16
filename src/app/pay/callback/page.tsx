import { syncPaystackPayment } from "@/lib/payments/sync";
import { Alert, ButtonLink, Logo } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment status", robots: { index: false } };

type Props = { searchParams: Promise<{ reference?: string; trxref?: string }> };

/**
 * Paystack redirects here after checkout. The redirect itself proves nothing:
 * we call Paystack's verify API server-side and show whatever that says.
 */
export default async function PayCallback({ searchParams }: Props) {
  const sp = await searchParams;
  const reference = sp.reference ?? sp.trxref ?? "";
  const valid = /^LS_[A-Za-z0-9]{16,40}$/.test(reference);
  const result = valid ? await syncPaystackPayment(reference) : null;

  let tone: "success" | "error" | "info" | "warn" = "info";
  let title = "Checking your payment…";
  let body = "We're confirming with Paystack. This can take a minute.";

  if (!valid || (result && !result.ok && result.error === "not_found")) {
    tone = "error"; title = "We couldn't find this payment"; body = "If money left your account, contact the person you were gifting with your bank receipt.";
  } else if (result && !result.ok) {
    tone = "warn"; title = "We couldn't reach Paystack"; body = "Your payment may still go through. Refresh this page in a minute — don't pay again yet.";
  } else if (result?.ok) {
    switch (result.giftStatus) {
      case "verified":
        tone = "success"; title = "Thank you! Your gift was received 🎉"; body = "Paystack confirmed your payment. You just made someone's day.";
        break;
      case "failed":
        tone = "error"; title = "Payment didn't go through"; body = "No gift was recorded. You can try again from the celebration page.";
        break;
      case "abandoned":
        tone = "warn"; title = "Payment not completed"; body = "It looks like checkout was closed before paying. You can try again anytime.";
        break;
      default:
        tone = "info"; title = "Payment still processing"; body = "Paystack hasn't confirmed this yet. Refresh in a minute — please don't pay twice.";
    }
  }

  const username = result?.ok ? result.username : null;
  return (
    <main id="main" className="confetti-bg flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-md space-y-4 text-center">
        <Logo />
        <h1 className="text-2xl font-extrabold text-plum">{title}</h1>
        <Alert tone={tone}>{body}</Alert>
        {valid && <p className="text-xs text-ink-muted">Reference: {reference}</p>}
        <div className="flex flex-col gap-2">
          {username && <ButtonLink href={`/u/${username}`}>Back to the celebration</ButtonLink>}
          <ButtonLink href="/" variant="ghost">LittleSomething home</ButtonLink>
        </div>
      </div>
    </main>
  );
}
