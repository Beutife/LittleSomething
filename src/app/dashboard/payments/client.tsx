"use client";

import { useActionState, useState, useTransition } from "react";
import { NIGERIAN_BANKS } from "@/lib/payments/bank-transfer";
import { checkPayoutAccount, connectPayoutAccount, removeBankTransferDetails, saveBankTransferDetails, type BankDetailsState, type PayoutState } from "./actions";
import { savePaymentLink, type ActionState } from "../actions";
import { Alert, Button, Field } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-status";

export function PayoutAccountForm({ banks }: { banks: Array<{ name: string; code: string }> }) {
  const [checked, check] = useActionState<PayoutState, FormData>(checkPayoutAccount, { step: "idle" });
  const [saved, connect] = useActionState<PayoutState, FormData>(connectPayoutAccount, { step: "idle" });
  const [restart, setRestart] = useState(0);

  if (saved.step === "done") return <Alert tone="success">{saved.message}</Alert>;

  if (checked.step === "confirm" && restart === 0) {
    return (
      <form action={connect} className="space-y-4">
        <input type="hidden" name="bank_code" value={checked.bankCode} />
        <input type="hidden" name="account_number" value={checked.accountNumber} />
        <input type="hidden" name="confirmed_account_name" value={checked.accountName} />
        <div className="rounded-xl bg-cream-100 p-4">
          <p className="text-sm text-ink-muted">Paystack found this account:</p>
          <p className="mt-1 text-lg font-bold text-plum">{checked.accountName}</p>
          <p className="text-sm text-ink-muted">{checked.bankName} · ••••{checked.accountNumber.slice(-4)}</p>
        </div>
        <p className="text-sm">Is this your account? Gifts will be paid here automatically.</p>
        {saved.step === "idle" && saved.error && <Alert tone="error">{saved.error}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <SubmitButton pendingText="Connecting…">Yes, connect this account</SubmitButton>
          <Button type="button" variant="ghost" onClick={() => setRestart((n) => n + 1)}>No, change details</Button>
        </div>
      </form>
    );
  }

  return (
    <form action={(fd) => { setRestart(0); return check(fd); }} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bank" name="bank_code">
          <select id="bank_code" name="bank_code" className="input" required defaultValue="">
            <option value="" disabled>Choose your bank</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Account number" name="account_number" hint="10 digits (NUBAN)">
          <input id="account_number" name="account_number" className="input" inputMode="numeric" pattern="\d{10}" maxLength={10} autoComplete="off" required />
        </Field>
      </div>
      {checked.step === "idle" && checked.error && <Alert tone="error">{checked.error}</Alert>}
      <SubmitButton pendingText="Checking with Paystack…">Check account</SubmitButton>
      <p className="text-xs text-ink-muted">
        Your account number is sent securely to Paystack to set up your payouts. LittleSomething keeps only your bank, account name and the last 4 digits.
      </p>
    </form>
  );
}

export function PaymentLinkForm({ link }: { link: string | null }) {
  const [state, action] = useActionState<ActionState, FormData>(savePaymentLink, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field label="Personal Paystack payment link" name="paystack_payment_link" error={state.errors?.paystack_payment_link}>
        <input id="paystack_payment_link" name="paystack_payment_link" className="input" defaultValue={link ?? ""} placeholder="https://paystack.com/pay/your-page" inputMode="url" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton>Save link</SubmitButton>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Direct bank transfer details
// ---------------------------------------------------------------------------

export function BankDetailsForm({ current }: {
  current: { bank: string | null; number: string | null; name: string | null };
}) {
  const [state, action] = useActionState<BankDetailsState, FormData>(saveBankTransferDetails, {});
  const [pending, start] = useTransition();
  const [removed, setRemoved] = useState<BankDetailsState>({});
  const listed = current.bank ? (NIGERIAN_BANKS as readonly string[]).includes(current.bank) : true;
  const [other, setOther] = useState(!listed);
  const e = state.errors ?? {};

  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bank" name="bank_select" error={other ? undefined : e.transfer_bank_name}>
          <select id="bank_select" className="input" defaultValue={listed ? current.bank ?? "" : "__other"}
            name={other ? undefined : "transfer_bank_name"}
            onChange={(ev) => setOther(ev.target.value === "__other")}>
            <option value="" disabled>Choose your bank</option>
            {NIGERIAN_BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
            <option value="__other">Other bank…</option>
          </select>
        </Field>
        {other && (
          <Field label="Bank name" name="transfer_bank_name" error={e.transfer_bank_name}>
            <input id="transfer_bank_name" name="transfer_bank_name" className="input" maxLength={80} defaultValue={listed ? "" : current.bank ?? ""} />
          </Field>
        )}
        <Field label="Account number" name="transfer_account_number" error={e.transfer_account_number} hint="10 digits">
          <input id="transfer_account_number" name="transfer_account_number" className="input" inputMode="numeric" maxLength={10}
            autoComplete="off" defaultValue={current.number ?? ""} />
        </Field>
        <Field label="Account name" name="transfer_account_name" error={e.transfer_account_name} hint="Exactly as your bank shows it">
          <input id="transfer_account_name" name="transfer_account_name" className="input" maxLength={120} defaultValue={current.name ?? ""} />
        </Field>
      </div>
      {state.message && <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>}
      {removed.message && <Alert tone={removed.ok ? "info" : "error"}>{removed.message}</Alert>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{current.number ? "Update bank details" : "Save bank details"}</SubmitButton>
        {current.number && (
          <Button type="button" variant="ghost" disabled={pending}
            onClick={() => { if (confirm("Remove your bank details? People won't be able to send gifts until you add them again.")) start(async () => setRemoved(await removeBankTransferDetails())); }}>
            Remove
          </Button>
        )}
      </div>
      <p className="text-xs text-ink-muted">
        Your account details are shown only to people who choose to send you a gift, never on your public page. Double-check them — money sent to a wrong account is hard to get back.
      </p>
    </form>
  );
}
