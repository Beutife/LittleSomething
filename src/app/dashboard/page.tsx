import Link from "next/link";
import { getDashboardContext } from "./data";
import { Badge, ButtonLink, EmptyState, Progress } from "@/components/ui";
import { ShareLinkCard } from "@/components/share-button";
import { formatNaira, progressPercent } from "@/lib/money";
import { STATUS_LABELS, type GiftStatus } from "@/lib/payments/status";

export default async function DashboardHome() {
  const { supabase, profile, celebration, payment } = await getDashboardContext();
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const pagePath = profile?.username ? `/u/${profile.username}` : null;
  const pageUrl = pagePath ? (site ? `${site}${pagePath}` : pagePath) : null;

  const steps = [
    { done: !!profile?.username, label: "Choose your username", href: "/dashboard/profile" },
    { done: !!celebration, label: "Describe your celebration", href: "/dashboard/profile" },
    { done: !!payment?.transfer_account_number || payment?.subaccount_status === "verified", label: "Add the bank account gifts go to", href: "/dashboard/payments" },
    { done: !!celebration?.is_published, label: "Publish your page", href: "/dashboard/profile" },
  ];
  const onboarding = steps.some((s) => !s.done);

  const [{ data: summaryRows }, { data: recentGifts }, { data: recentMessages }, { data: wishlist }, { data: goals }] = await Promise.all([
    supabase.rpc("creator_gift_summary"),
    supabase.from("gifts").select("id, amount_kobo, supporter_name, is_anonymous, status, kind, created_at")
      .in("status", ["verified", "creator_confirmed", "externally_reported"]).order("created_at", { ascending: false }).limit(6),
    supabase.from("messages").select("id, author_name, is_anonymous, body, visibility, created_at").order("created_at", { ascending: false }).limit(4),
    supabase.from("wishlist_items").select("id, name, raised_kobo, target_amount_kobo").eq("is_active", true).limit(4),
    supabase.from("gift_goals").select("id, title, raised_kobo, target_amount_kobo").eq("is_active", true).limit(4),
  ]);
  const summary = (summaryRows as Array<{ total_confirmed_kobo: number; confirmed_count: number; supporter_count: number; awaiting_review_count: number }> | null)?.[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-plum">Your celebration</h1>
        </div>
      </div>

      {pageUrl ? (
        <ShareLinkCard path={pageUrl} title={celebration?.title ?? profile?.display_name ?? "My celebration"} published={!!celebration?.is_published && !celebration?.is_suspended} />
      ) : (
        <section className="card text-sm">
          <p className="font-semibold text-plum">Get your shareable link</p>
          <p className="mt-1 text-ink-muted">Choose a username in <a href="/dashboard/profile" className="font-semibold underline">Page &amp; profile</a> and your link will be littlesomething…/u/your-username.</p>
        </section>
      )}

      {onboarding && (
        <section className="card space-y-3" aria-labelledby="onboarding-heading">
          <h2 id="onboarding-heading" className="text-lg font-bold text-plum">Let&apos;s get your page ready 🎈</h2>
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={s.label} className="flex items-center gap-3">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${s.done ? "bg-emerald-500 text-white" : "bg-cream-200 text-plum"}`}>
                  {s.done ? "✓" : i + 1}
                </span>
                {s.done ? <span className="text-ink-muted line-through">{s.label}</span> : <Link href={s.href} className="font-semibold text-plum underline">{s.label}</Link>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-3">
        <div className="card">
          <p className="text-sm text-ink-muted">Gifts received</p>
          <p className="mt-1 text-3xl font-extrabold text-plum">{formatNaira(Number(summary?.total_confirmed_kobo ?? 0))}</p>
          <p className="text-xs text-ink-muted">Confirmed only</p>
        </div>
        <div className="card">
          <p className="text-sm text-ink-muted">Supporters</p>
          <p className="mt-1 text-3xl font-extrabold text-plum">{Number(summary?.supporter_count ?? 0)}</p>
          <p className="text-xs text-ink-muted">{Number(summary?.confirmed_count ?? 0)} confirmed gifts</p>
        </div>
        <div className="card">
          <p className="text-sm text-ink-muted">Waiting for you to check</p>
          <p className="mt-1 text-3xl font-extrabold text-coral-600">{Number(summary?.awaiting_review_count ?? 0)}</p>
          <Link href="/dashboard/gifts?filter=review" className="text-xs font-semibold text-plum underline">Review payment-link gifts</Link>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-plum">Recent contributions</h2>
          {recentGifts && recentGifts.length > 0 ? (
            <ul className="card divide-y divide-plum-100 p-0 sm:p-0">
              {recentGifts.map((g) => {
                const s = STATUS_LABELS[g.status as GiftStatus];
                return (
                  <li key={g.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="font-semibold text-plum">{formatNaira(Number(g.amount_kobo))}</p>
                      <p className="text-xs text-ink-muted">{g.is_anonymous || !g.supporter_name ? "Anonymous" : g.supporter_name}</p>
                    </div>
                    <Badge tone={s.tone}>{s.label}</Badge>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState emoji="🎁" title="No gifts yet">Share your page link to start receiving gifts.</EmptyState>
          )}
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-plum">Recent messages</h2>
          {recentMessages && recentMessages.length > 0 ? (
            <ul className="space-y-3">
              {recentMessages.map((m) => (
                <li key={m.id} className="card py-4">
                  <p className="line-clamp-3 text-sm">{m.body}</p>
                  <p className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
                    — {m.is_anonymous || !m.author_name ? "Anonymous" : m.author_name}
                    {m.visibility === "private" && <Badge>Private</Badge>}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState emoji="💌" title="No messages yet">Notes from friends will show up here.</EmptyState>
          )}
        </section>
      </div>

      {((wishlist?.length ?? 0) > 0 || (goals?.length ?? 0) > 0) && (
        <section className="card space-y-4">
          <h2 className="text-lg font-bold text-plum">Progress</h2>
          {[...(wishlist ?? []).map((w) => ({ id: w.id, t: w.name, r: Number(w.raised_kobo), g: Number(w.target_amount_kobo) })),
            ...(goals ?? []).map((g) => ({ id: g.id, t: g.title, r: Number(g.raised_kobo), g: Number(g.target_amount_kobo) }))].map((x) => (
            <div key={x.id} className="space-y-1">
              <div className="flex justify-between text-sm"><span className="font-semibold text-plum">{x.t}</span><span className="text-ink-muted">{formatNaira(x.r)} / {formatNaira(x.g)}</span></div>
              <Progress percent={progressPercent(x.r, x.g)} label={x.t} />
            </div>
          ))}
        </section>
      )}

      {!pageUrl && <ButtonLink href="/dashboard/profile">Set up my page</ButtonLink>}
    </div>
  );
}
