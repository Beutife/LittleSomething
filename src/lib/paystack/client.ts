import "server-only";
import { getServerEnv } from "@/lib/env";
import type { PaystackTransactionData } from "./verify";

const BASE = "https://api.paystack.co";

export class PaystackError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function paystackFetch<T>(path: string, init: RequestInit & { revalidate?: number } = {}): Promise<T> {
  const { PAYSTACK_SECRET_KEY } = getServerEnv();
  if (!PAYSTACK_SECRET_KEY) throw new PaystackError("PAYSTACK_SECRET_KEY is not configured", 500);
  const { revalidate, ...rest } = init;
  const res = await fetch(BASE + path, {
    ...rest,
    headers: {
      Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
      "Content-Type": "application/json",
      ...(rest.headers ?? {}),
    },
    ...(revalidate ? { next: { revalidate } } : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: unknown } | null;
  if (!res.ok || !json || json.status !== true) {
    throw new PaystackError(json?.message ?? `Paystack request failed (${res.status})`, res.status);
  }
  return json.data as T;
}

// ---------------------------------------------------------------------------
// Checkout (Popup) — split to the creator's subaccount
// ---------------------------------------------------------------------------
export interface InitializeParams {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  subaccountCode: string;
  /** LittleSomething's share in kobo; the subaccount receives the rest. 0 = free mode. */
  platformFeeKobo: number;
  /** "account" = LittleSomething pays Paystack's fee; "subaccount" = the creator's share does (free mode). */
  bearer: "account" | "subaccount";
  metadata: Record<string, string>;
}

export async function initializeSplitTransaction(p: InitializeParams) {
  return paystackFetch<{ authorization_url: string; access_code: string; reference: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: p.email,
      amount: p.amountKobo, // integer kobo
      currency: "NGN",
      reference: p.reference,
      callback_url: p.callbackUrl, // used if Popup can't open and we fall back to redirect
      subaccount: p.subaccountCode,
      // flat amount to the main account; overrides the subaccount's saved percentage
      transaction_charge: p.platformFeeKobo,
      bearer: p.bearer,
      metadata: JSON.stringify(p.metadata),
    }),
  });
}

export async function verifyTransaction(reference: string): Promise<PaystackTransactionData> {
  if (!/^LS_[A-Za-z0-9]{16,40}$/.test(reference)) throw new PaystackError("Invalid reference", 400);
  return paystackFetch<PaystackTransactionData>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

// ---------------------------------------------------------------------------
// Payout accounts
// ---------------------------------------------------------------------------
export interface Bank {
  name: string;
  code: string;
  active: boolean;
}

/**
 * All Nigerian banks and fintechs that can receive NGN settlements (OPay,
 * Moniepoint, PalmPay, Kuda… included). Follows Paystack's cursor pagination.
 * Cached for a day.
 */
export async function listBanks(): Promise<Bank[]> {
  const { PAYSTACK_SECRET_KEY } = getServerEnv();
  if (!PAYSTACK_SECRET_KEY) throw new PaystackError("PAYSTACK_SECRET_KEY is not configured", 500);
  const out = new Map<string, Bank>();
  let next: string | null = null;
  for (let page = 0; page < 10; page++) {
    const qs = new URLSearchParams({ country: "nigeria", currency: "NGN", use_cursor: "true", perPage: "100" });
    if (next) qs.set("next", next);
    const res = await fetch(`${BASE}/bank?${qs}`, {
      headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as {
      status?: boolean; message?: string;
      data?: Array<{ name: string; code: string; active?: boolean; is_deleted?: boolean }>;
      meta?: { next?: string | null };
    } | null;
    if (!res.ok || !json?.status || !Array.isArray(json.data)) throw new PaystackError(json?.message ?? "Could not load banks", res.status);
    for (const b of json.data) {
      if (b.code && b.active !== false && !b.is_deleted && !out.has(b.code)) out.set(b.code, { name: b.name, code: b.code, active: true });
    }
    next = json.meta?.next ?? null;
    if (!next) break;
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function resolveAccount(accountNumber: string, bankCode: string) {
  const qs = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
  return paystackFetch<{ account_number: string; account_name: string }>(`/bank/resolve?${qs}`);
}

export interface SubaccountInput {
  businessName: string;
  bankCode: string;
  accountNumber: string;
  percentageCharge: number;
  email: string;
  userId: string;
}

export interface Subaccount {
  subaccount_code: string;
  account_name?: string | null;
  settlement_bank?: string | null;
  account_number?: string;
}

export async function createSubaccount(s: SubaccountInput) {
  return paystackFetch<Subaccount>("/subaccount", {
    method: "POST",
    body: JSON.stringify({
      business_name: s.businessName.slice(0, 100),
      settlement_bank: s.bankCode, // Paystack expects the bank CODE here
      account_number: s.accountNumber,
      percentage_charge: s.percentageCharge,
      description: "LittleSomething creator payout account",
      primary_contact_email: s.email,
      metadata: JSON.stringify({ user_id: s.userId }),
    }),
  });
}

export async function updateSubaccount(code: string, s: SubaccountInput) {
  if (!/^ACCT_[A-Za-z0-9]+$/.test(code)) throw new PaystackError("Invalid subaccount code", 400);
  return paystackFetch<Subaccount>(`/subaccount/${encodeURIComponent(code)}`, {
    method: "PUT",
    body: JSON.stringify({
      business_name: s.businessName.slice(0, 100),
      description: "LittleSomething creator payout account",
      settlement_bank: s.bankCode,
      account_number: s.accountNumber,
      percentage_charge: s.percentageCharge,
      primary_contact_email: s.email,
      active: true,
    }),
  });
}

export async function setSubaccountActive(code: string, businessName: string, active: boolean) {
  if (!/^ACCT_[A-Za-z0-9]+$/.test(code)) throw new PaystackError("Invalid subaccount code", 400);
  return paystackFetch<Subaccount>(`/subaccount/${encodeURIComponent(code)}`, {
    method: "PUT",
    body: JSON.stringify({ business_name: businessName.slice(0, 100), description: "LittleSomething creator payout account", active }),
  });
}
