import { z } from "zod";

/**
 * Banks and fintechs Nigerians commonly receive money into. "Other" lets a
 * creator type a bank that isn't listed.
 */
export const NIGERIAN_BANKS = [
  "Access Bank", "Citibank Nigeria", "Ecobank Nigeria", "Fidelity Bank", "First Bank of Nigeria",
  "First City Monument Bank (FCMB)", "Globus Bank", "Guaranty Trust Bank (GTBank)", "Jaiz Bank", "Keystone Bank",
  "Kuda Bank", "Lotus Bank", "Moniepoint MFB", "OPay", "Optimus Bank", "PalmPay", "Parallex Bank",
  "Polaris Bank", "Providus Bank", "Stanbic IBTC Bank", "Standard Chartered Bank", "Sterling Bank",
  "SunTrust Bank", "Taj Bank", "Titan Trust Bank", "Union Bank of Nigeria", "United Bank for Africa (UBA)",
  "Unity Bank", "VFD Microfinance Bank", "Wema Bank (ALAT)", "Zenith Bank",
] as const;

export const bankTransferSchema = z.object({
  transfer_bank_name: z.string().trim().min(2, "Choose your bank").max(80),
  transfer_account_number: z.string().trim().regex(/^\d{10}$/, "Account numbers have 10 digits"),
  transfer_account_name: z
    .string()
    .trim()
    .min(2, "Enter the name on the account")
    .max(120)
    .regex(/^[\p{L}\p{M}0-9 .,'&()-]+$/u, "Use letters, numbers and spaces only"),
});

/** Short code the supporter puts in the transfer narration so the creator can match it. */
export function transferCode(reference: string): string {
  return `LS-${reference.slice(-6).toUpperCase()}`;
}

export interface BankTransferDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
}
