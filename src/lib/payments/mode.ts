export type PaymentMode = "bank_transfer" | "creator_link" | "platform_split";

export interface CreatorPaymentMethod {
  paystack_payment_link: string | null;
  paystack_subaccount_code: string | null;
  subaccount_status: "none" | "pending_review" | "verified" | "rejected";
  transfer_account_number?: string | null;
  transfer_bank_name?: string | null;
  transfer_account_name?: string | null;
}

export interface PaymentFlagsLike {
  bankTransfers?: boolean;
  creatorLinks: boolean;
  platformSplit: boolean;
}

export function hasBankTransferDetails(m: CreatorPaymentMethod | null): boolean {
  return !!(m?.transfer_account_number && m.transfer_bank_name && m.transfer_account_name);
}

/**
 * Pick how a gift will be paid, in this order:
 *  1. Direct bank transfer to the creator's own account (default, free).
 *  2. Paystack Popup split to a verified payout account (switched off by default).
 *  3. The creator's personal Paystack link (legacy fallback, off by default).
 */
export function choosePaymentMode(flags: PaymentFlagsLike, method: CreatorPaymentMethod | null): PaymentMode | null {
  if (!method) return null;
  if (flags.bankTransfers && hasBankTransferDetails(method)) return "bank_transfer";
  if (flags.platformSplit && method.subaccount_status === "verified" && !!method.paystack_subaccount_code) {
    return "platform_split";
  }
  if (flags.creatorLinks && method.paystack_payment_link) return "creator_link";
  return null;
}
