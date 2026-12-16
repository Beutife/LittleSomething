/** Money helpers. All amounts are stored and compared as integer kobo. */

export const CURRENCY = "NGN" as const;
export type Currency = typeof CURRENCY;

export const MIN_GIFT_KOBO = 100_00; // ₦100
export const MAX_GIFT_KOBO = 10_000_000_00; // ₦10,000,000 per gift
export const SUGGESTED_AMOUNTS_NAIRA = [100, 500, 1_000, 2_000, 5_000, 10_000] as const;

/**
 * Convert a naira amount (number or string such as "1,500" or "1500.50")
 * to integer kobo without floating-point drift. Returns null if invalid.
 */
export function nairaToKobo(input: number | string): number | null {
  let s: string;
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) return null;
    s = input.toFixed(2);
  } else {
    s = input.trim().replace(/[₦,\s]/g, "");
  }
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const whole = Number(m[1]);
  const fraction = Number(((m[2] ?? "") + "00").slice(0, 2));
  const kobo = whole * 100 + fraction;
  return Number.isSafeInteger(kobo) ? kobo : null;
}

export function koboToNaira(kobo: number): number {
  return kobo / 100;
}

export function formatNaira(kobo: number, opts: { showKobo?: boolean } = {}): string {
  const naira = koboToNaira(kobo);
  const showKobo = opts.showKobo ?? kobo % 100 !== 0;
  return (
    "₦" +
    naira.toLocaleString("en-NG", {
      minimumFractionDigits: showKobo ? 2 : 0,
      maximumFractionDigits: showKobo ? 2 : 0,
    })
  );
}

export function isValidGiftAmountKobo(kobo: number): boolean {
  return Number.isSafeInteger(kobo) && kobo >= MIN_GIFT_KOBO && kobo <= MAX_GIFT_KOBO;
}

export function progressPercent(raisedKobo: number, targetKobo: number): number {
  if (targetKobo <= 0) return 0;
  return Math.min(100, Math.floor((raisedKobo / targetKobo) * 100));
}
