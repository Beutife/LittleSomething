import { getDashboardContext } from "../data";
import { BankDetailsForm, PaymentLinkForm, PayoutAccountForm } from "./client";
import { Alert, Badge } from "@/components/ui";
import { getPaymentFlags } from "@/lib/flags";
import { getServerEnv } from "@/lib/env";
import { listBanks } from "@/lib/paystack/client";

export default async function PaymentsPage() {
  const { payment } = await getDashboardContext();
  const flags = await getPaymentFlags();
  const hasBank = !!(payment?.transfer_account_number && payment.transfer_bank_name && payment.transfer_account_name);

  // Paystack payout accounts are only shown if Paystack split payments are switched on.
  let banks: Array<{ name: string; code: string }> = [];
  let banksError = false;
  if (flags.platformSplit) {
    try {
      banks = getServerEnv().PAYSTACK_SECRET_KEY ? await listBanks() : [];
    } catch {
      banksError = true;
    }
  }
  const splitConnected = payment?.subaccount_status === "verified" && !!payment?.paystack_subaccount_code;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-plum">Receive gifts</h1>
        <p className="mt-1 text-sm text-ink-muted">Add the bank account your gifts should go to. Supporters transfer straight to you — LittleSomething never holds your money.</p>
      </div>

      <section className="card space-y-4" aria-labelledby="bank-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="bank-heading" className="text-lg font-bold text-plum">Your bank account</h2>
          {hasBank ? <Badge tone="good">Gifts are on</Badge> : <Badge>Not added</Badge>}
        </div>
        {!flags.bankTransfers && <Alert tone="warn">Bank transfers are temporarily switched off by the LittleSomething team.</Alert>}
        {hasBank && (
          <div className="rounded-xl bg-cream-100 p-4">
            <p className="text-lg font-bold text-plum">{payment?.transfer_account_name}</p>
            <p className="text-sm text-ink-muted">{payment?.transfer_bank_name} · {payment?.transfer_account_number}</p>
          </div>
        )}
        <BankDetailsForm current={{ bank: payment?.transfer_bank_name ?? null, number: payment?.transfer_account_number ?? null, name: payment?.transfer_account_name ?? null }} />
      </section>

      <section className="card space-y-3" aria-labelledby="how-heading">
        <h2 id="how-heading" className="text-lg font-bold text-plum">How it works</h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>A supporter picks an amount on your page and taps <strong>Send gift</strong>.</li>
          <li>They see your bank details and a short code (like <code>LS-7KQ2ZP</code>) to put in the transfer note, and send the money from their banking app.</li>
          <li>They tap <strong>“I&apos;ve sent it”</strong>. You check your bank alert, then tap <strong>I received it</strong> under <a href="/dashboard/gifts?filter=review" className="font-semibold underline">Gifts → Needs your check</a>.</li>
          <li>Once you confirm, the gift counts towards your goals and their note appears on your wall.</li>
        </ol>
        <p className="text-sm">💜 <strong>LittleSomething is free.</strong> You receive 100% of every transfer. Supporters may pay their bank&apos;s usual transfer charge, and the ₦50 stamp duty on transfers of ₦10,000+ is paid by the sender.</p>
      </section>

      {flags.platformSplit && (
        <section className="card space-y-4" aria-labelledby="payout-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="payout-heading" className="text-lg font-bold text-plum">Card payments via Paystack (optional)</h2>
            {splitConnected ? <Badge tone="good">Connected</Badge> : <Badge>Not connected</Badge>}
          </div>
          {banksError ? <Alert tone="warn">We couldn&apos;t reach Paystack. Please try again later.</Alert> : <PayoutAccountForm banks={banks} />}
        </section>
      )}

      {flags.creatorLinks && (
        <section className="card space-y-3">
          <h2 className="text-lg font-bold text-plum">Personal payment link (optional)</h2>
          <PaymentLinkForm link={payment?.paystack_payment_link ?? null} />
        </section>
      )}
    </div>
  );
}
