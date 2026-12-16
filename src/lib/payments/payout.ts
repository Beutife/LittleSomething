import { z } from "zod";

/** Nigerian NUBAN account numbers are exactly 10 digits. */
export const payoutAccountSchema = z.object({
  bank_code: z.string().trim().regex(/^[0-9A-Za-z]{2,12}$/, "Choose your bank"),
  account_number: z.string().trim().regex(/^\d{10}$/, "Account numbers have 10 digits"),
});

export const payoutConfirmSchema = payoutAccountSchema.extend({
  confirmed_account_name: z.string().trim().min(2).max(120),
});

export function last4(accountNumber: string): string {
  return accountNumber.slice(-4);
}

/** Compare names as Paystack returns them (case/spacing can differ). */
export function sameAccountName(a: string, b: string): boolean {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  return norm(a) === norm(b) && norm(a).length > 0;
}

export type PayoutStatus = "none" | "pending_review" | "verified" | "rejected";
