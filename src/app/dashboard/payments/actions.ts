"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { createSubaccount, listBanks, resolveAccount, updateSubaccount } from "@/lib/paystack/client";
import { last4, payoutAccountSchema, payoutConfirmSchema, sameAccountName } from "@/lib/payments/payout";

export type PayoutState =
  | { step: "idle"; message?: string; error?: string }
  | { step: "confirm"; bankCode: string; bankName: string; accountNumber: string; accountName: string; error?: string }
  | { step: "done"; message: string };

/** Per-user limit: stops people using us to look up other people's account names. */
async function allow(userId: string, bucket: string, max: number, windowSeconds: number) {
  const { data, error } = await createServiceClient().rpc("check_rate_limit", {
    p_key: `${bucket}:${userId}`,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  return !error && data === true;
}

async function bankName(code: string): Promise<string | null> {
  const banks = await listBanks();
  return banks.find((b) => b.code === code)?.name ?? null;
}

/** Step 1: ask Paystack who owns this account, and show the name to the creator. */
export async function checkPayoutAccount(_: PayoutState, form: FormData): Promise<PayoutState> {
  const { user } = await requireUser();
  if (!getServerEnv().PAYSTACK_SECRET_KEY) return { step: "idle", error: "Payouts are not configured yet. Please try again later." };
  const parsed = payoutAccountSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { step: "idle", error: parsed.error.issues[0]?.message };
  if (!(await allow(user.id, "payout-resolve", 6, 3600))) {
    return { step: "idle", error: "Too many attempts. Please try again in an hour." };
  }
  const { bank_code, account_number } = parsed.data;
  try {
    const name = await bankName(bank_code);
    if (!name) return { step: "idle", error: "Choose your bank from the list" };
    const resolved = await resolveAccount(account_number, bank_code);
    return { step: "confirm", bankCode: bank_code, bankName: name, accountNumber: account_number, accountName: resolved.account_name };
  } catch {
    return { step: "idle", error: "We couldn't find that account. Check the number and bank, then try again." };
  }
}

/** Step 2: the creator confirmed the name — create or update their Paystack subaccount. */
export async function connectPayoutAccount(_: PayoutState, form: FormData): Promise<PayoutState> {
  const { supabase, user } = await requireUser();
  const env = getServerEnv();
  const parsed = payoutConfirmSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { step: "idle", error: "Please start again." };
  const { bank_code, account_number, confirmed_account_name } = parsed.data;
  if (!(await allow(user.id, "payout-connect", 4, 3600))) {
    return { step: "idle", error: "Too many changes. Please try again in an hour." };
  }

  const { data: profile } = await supabase.from("profiles").select("display_name, is_suspended").eq("id", user.id).single();
  if (!profile || profile.is_suspended) return { step: "idle", error: "Your account can't receive payouts right now." };

  const db = createServiceClient();
  const { data: current } = await db
    .from("creator_payment_methods")
    .select("paystack_subaccount_code, subaccount_status")
    .eq("owner_id", user.id)
    .single();
  if (current?.subaccount_status === "rejected") {
    return { step: "idle", error: "Your payout account was paused by our team. Please contact support." };
  }

  try {
    // Re-resolve on the server: never trust the name or digits round-tripped through the browser.
    const [name, resolved] = await Promise.all([bankName(bank_code), resolveAccount(account_number, bank_code)]);
    if (!name || !sameAccountName(resolved.account_name, confirmed_account_name)) {
      return { step: "idle", error: "The account details changed. Please check them again." };
    }
    const input = {
      businessName: `${profile.display_name} (LittleSomething)`,
      bankCode: bank_code,
      accountNumber: account_number,
      percentageCharge: env.PLATFORM_FEE_PERCENT,
      email: user.email ?? "",
      userId: user.id,
    };
    const sub = current?.paystack_subaccount_code
      ? await updateSubaccount(current.paystack_subaccount_code, input)
      : await createSubaccount(input);
    if (!/^ACCT_[A-Za-z0-9]+$/.test(sub.subaccount_code)) throw new Error("Unexpected subaccount response");

    const now = new Date().toISOString();
    const { error } = await db
      .from("creator_payment_methods")
      .update({
        paystack_subaccount_code: sub.subaccount_code,
        subaccount_status: "verified", // Paystack resolved the account and the creator confirmed the name
        settlement_bank_name: name,
        settlement_bank_code: bank_code,
        settlement_account_last4: last4(account_number), // never store the full number
        settlement_account_name: resolved.account_name,
        platform_percentage: env.PLATFORM_FEE_PERCENT,
        preferred_mode: "platform_split",
        payout_updated_at: now,
        ...(current?.paystack_subaccount_code ? {} : { payout_connected_at: now }),
      })
      .eq("owner_id", user.id);
    if (error) throw error;

    await db.from("audit_log").insert({
      actor_id: user.id,
      action: current?.paystack_subaccount_code ? "payout_account_changed" : "payout_account_connected",
      target_type: "profile",
      target_id: user.id,
      details: { bank: name, last4: last4(account_number) },
    });
  } catch (e) {
    console.error("payout connect failed", (e as Error).message);
    return { step: "idle", error: "Paystack couldn't save your payout account. Please try again." };
  }

  revalidatePath("/dashboard", "layout");
  return { step: "done", message: "Your payout account is connected 🎉" };
}

// ---------------------------------------------------------------------------
// Direct bank transfer (no payment processor)
// ---------------------------------------------------------------------------
export type BankDetailsState = { ok?: boolean; message?: string; errors?: Record<string, string> };

export async function saveBankTransferDetails(_: BankDetailsState, form: FormData): Promise<BankDetailsState> {
  const { supabase, user } = await requireUser();
  const { bankTransferSchema } = await import("@/lib/payments/bank-transfer");
  const parsed = bankTransferSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors };
  }
  if (!(await allow(user.id, "bank-details", 10, 3600))) return { message: "Too many changes. Please try again in an hour." };

  const { data: profile } = await supabase.from("profiles").select("is_suspended").eq("id", user.id).single();
  if (!profile || profile.is_suspended) return { message: "Your account can't receive gifts right now." };

  const d = parsed.data;
  const { error } = await supabase
    .from("creator_payment_methods")
    .update({
      transfer_bank_name: d.transfer_bank_name,
      transfer_account_number: d.transfer_account_number,
      transfer_account_name: d.transfer_account_name.toUpperCase(),
      transfer_updated_at: new Date().toISOString(),
    })
    .eq("owner_id", user.id);
  if (error) return { message: "Could not save your bank details. Please try again." };

  await createServiceClient().from("audit_log").insert({
    actor_id: user.id,
    action: "bank_details_saved",
    target_type: "profile",
    target_id: user.id,
    details: { bank: d.transfer_bank_name, last4: d.transfer_account_number.slice(-4) },
  });
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Bank details saved. People can now send you gifts 🎉" };
}

export async function removeBankTransferDetails(): Promise<BankDetailsState> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("creator_payment_methods")
    .update({ transfer_bank_name: null, transfer_account_number: null, transfer_account_name: null, transfer_updated_at: new Date().toISOString() })
    .eq("owner_id", user.id);
  if (error) return { message: "Could not remove your bank details." };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Bank details removed. Gifts are paused until you add them again." };
}
