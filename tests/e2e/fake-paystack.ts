/** In-memory stand-in for the Paystack API, mirroring the fields our code reads. */
export function createFakePaystack() {
  const banks = [
    { name: "Access Bank", code: "044", active: true },
    { name: "OPay Digital Services Limited (OPay)", code: "999992", active: true },
    { name: "Moniepoint MFB", code: "50515", active: true },
  ];
  const accounts = new Map<string, string>([
    ["044:0123456789", "BEULAH CHIOMA UDE"],
    ["999992:8031234567", "BEULAH UDE"],
  ]);
  const subaccounts = new Map<string, { bank: string; account: string; percentage: number; active: boolean }>();
  const txns = new Map<string, {
    amount: number; email: string; subaccount: string; charge: number; bearer: string;
    status: "ongoing" | "success" | "failed" | "abandoned"; paidAmount?: number; id: number;
  }>();
  let n = 0;

  return {
    state: { subaccounts, txns },
    listBanks: async () => banks,
    resolveAccount: async (accountNumber: string, bankCode: string) => {
      const name = accounts.get(`${bankCode}:${accountNumber}`);
      if (!name) throw new Error("Could not resolve account name");
      return { account_number: accountNumber, account_name: name };
    },
    createSubaccount: async (s: { bankCode: string; accountNumber: string; percentageCharge: number }) => {
      const code = `ACCT_fake${++n}`;
      subaccounts.set(code, { bank: s.bankCode, account: s.accountNumber, percentage: s.percentageCharge, active: true });
      return { subaccount_code: code };
    },
    updateSubaccount: async (code: string, s: { bankCode: string; accountNumber: string; percentageCharge: number }) => {
      subaccounts.set(code, { bank: s.bankCode, account: s.accountNumber, percentage: s.percentageCharge, active: true });
      return { subaccount_code: code };
    },
    setSubaccountActive: async (code: string, _name: string, active: boolean) => {
      const s = subaccounts.get(code);
      if (s) s.active = active;
      return { subaccount_code: code };
    },
    initializeSplitTransaction: async (p: { email: string; amountKobo: number; reference: string; subaccountCode: string; platformFeeKobo: number; bearer: string }) => {
      const sub = subaccounts.get(p.subaccountCode);
      if (!sub || !sub.active) throw new Error("Subaccount not found or inactive");
      txns.set(p.reference, { amount: p.amountKobo, email: p.email, subaccount: p.subaccountCode, charge: p.platformFeeKobo, bearer: p.bearer, status: "ongoing", id: ++n });
      return { authorization_url: `https://checkout.paystack.com/${p.reference}`, access_code: `acc_${p.reference}`, reference: p.reference };
    },
    verifyTransaction: async (reference: string) => {
      const t = txns.get(reference);
      if (!t) throw new Error("Transaction not found");
      return {
        id: t.id, status: t.status, reference, amount: t.paidAmount ?? t.amount, currency: "NGN", channel: "card",
        fees: Math.min(Math.ceil(t.amount * 0.015) + (t.amount >= 250_000 ? 10_000 : 0), 200_000),
        gateway_response: t.status === "success" ? "Successful" : "Pending",
        subaccount: { subaccount_code: t.subaccount },
      };
    },
    /** Simulate what the visitor does in the Popup. */
    pay(reference: string) { txns.get(reference)!.status = "success"; },
    cancel(reference: string) { txns.get(reference)!.status = "abandoned"; },
    tamperAmount(reference: string, kobo: number) { const t = txns.get(reference)!; t.status = "success"; t.paidAmount = kobo; },
  };
}
