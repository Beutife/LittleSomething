/** Gift lifecycle. Mirrors public.gift_status_transition_allowed() in SQL. */
export const GIFT_STATUSES = [
  "pending",
  "verified",
  "failed",
  "abandoned",
  "awaiting_external",
  "externally_reported",
  "creator_confirmed",
  "creator_rejected",
] as const;
export type GiftStatus = (typeof GIFT_STATUSES)[number];

/** Only these statuses count as money received. */
export const CONFIRMED_STATUSES: readonly GiftStatus[] = ["verified", "creator_confirmed"];

export function isConfirmed(status: GiftStatus): boolean {
  return CONFIRMED_STATUSES.includes(status);
}

const TRANSITIONS: Record<GiftStatus, readonly GiftStatus[]> = {
  pending: ["verified", "failed", "abandoned"],
  abandoned: ["verified", "failed"],
  failed: ["verified"],
  awaiting_external: ["externally_reported", "creator_confirmed", "creator_rejected", "abandoned"],
  externally_reported: ["creator_confirmed", "creator_rejected"],
  creator_rejected: ["creator_confirmed"],
  verified: [],
  creator_confirmed: [],
};

export function canTransition(from: GiftStatus, to: GiftStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

/** Statuses a gift may be in when we move it to `to` (used in conditional UPDATEs). */
export function allowedFromStatuses(to: GiftStatus): GiftStatus[] {
  return GIFT_STATUSES.filter((s) => s !== to && TRANSITIONS[s].includes(to));
}

export const STATUS_LABELS: Record<GiftStatus, { label: string; tone: "good" | "warn" | "bad" | "neutral" }> = {
  pending: { label: "Payment pending", tone: "neutral" },
  verified: { label: "Verified by Paystack", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  abandoned: { label: "Abandoned", tone: "bad" },
  awaiting_external: { label: "Waiting for transfer", tone: "neutral" },
  externally_reported: { label: "Supporter says they sent it — check your bank", tone: "warn" },
  creator_confirmed: { label: "Confirmed by you", tone: "good" },
  creator_rejected: { label: "Not received", tone: "bad" },
};
