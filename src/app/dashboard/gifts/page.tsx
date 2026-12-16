import Link from "next/link";
import { getDashboardContext } from "../data";
import { ReviewButtons } from "./review";
import { Alert, Badge, EmptyState, cn } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import { STATUS_LABELS, type GiftStatus } from "@/lib/payments/status";
import { transferCode } from "@/lib/payments/bank-transfer";

const FILTERS: Record<string, { label: string; statuses: GiftStatus[] }> = {
  received: { label: "Received", statuses: ["verified", "creator_confirmed"] },
  review: { label: "Needs your check", statuses: ["awaiting_external", "externally_reported"] },
  pending: { label: "Pending", statuses: ["pending"] },
  unsuccessful: { label: "Unsuccessful", statuses: ["failed", "abandoned", "creator_rejected"] },
};

export default async function GiftsPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { supabase } = await getDashboardContext();
  const filterKey = (await searchParams).filter ?? "received";
  const filter = FILTERS[filterKey] ?? FILTERS.received!;
  const { data, error } = await supabase
    .from("gifts")
    .select("id, kind, amount_kobo, supporter_name, supporter_email, is_anonymous, status, payment_mode, reference, created_at, wishlist_items(name), gift_goals(title)")
    .in("status", filter.statuses)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error("Could not load gifts");

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold text-plum">Gifts</h1>
      <nav aria-label="Filter gifts" className="flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([k, f]) => (
          <Link key={k} href={`/dashboard/gifts?filter=${k}`} aria-current={k === filterKey ? "page" : undefined}
            className={cn("rounded-full px-4 py-2 text-sm font-semibold", k === filterKey ? "bg-plum text-white" : "bg-white text-plum ring-1 ring-plum-100")}>
            {f.label}
          </Link>
        ))}
      </nav>
      {filterKey === "review" && (
        <Alert tone="warn">
          These supporters said they sent you a bank transfer. Check your bank app for each amount (look for the transfer note, e.g. LS-7KQ2ZP), then tap “I received it” or “Not received”. Only confirmed gifts count in your totals and progress.
        </Alert>
      )}
      {!data || data.length === 0 ? (
        <EmptyState emoji="🎁" title="Nothing here yet">Gifts will appear here as people celebrate you.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.map((g) => {
            const s = STATUS_LABELS[g.status as GiftStatus];
            const item = (g.wishlist_items as { name?: string } | null)?.name ?? (g.gift_goals as { title?: string } | null)?.title;
            return (
              <li key={g.id} className="card flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-lg font-bold text-plum">{formatNaira(Number(g.amount_kobo))}</p>
                  <p className="text-sm text-ink-muted">
                    {g.is_anonymous || !g.supporter_name ? "Anonymous" : g.supporter_name}
                    {item ? ` · for ${item}` : g.kind === "surprise" ? " · Surprise" : ""}
                    {" · "}{new Date(g.created_at).toLocaleDateString("en-NG", { dateStyle: "medium" })}
                  </p>
                  <p className="text-xs text-ink-muted">{g.payment_mode === "bank_transfer" ? <>Transfer note <strong className="text-plum">{transferCode(g.reference)}</strong> · </> : null}Ref {g.reference}{g.supporter_email && !g.is_anonymous ? ` · ${g.supporter_email}` : ""}</p>
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <Badge tone={s.tone}>{s.label}</Badge>
                  {["creator_link", "bank_transfer"].includes(g.payment_mode) && ["awaiting_external", "externally_reported", "creator_rejected"].includes(g.status) && (
                    <ReviewButtons giftId={g.id} />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
