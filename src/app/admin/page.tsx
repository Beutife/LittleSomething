import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { Alert, Badge, Logo, cn } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import { STATUS_LABELS, type GiftStatus } from "@/lib/payments/status";
import { FlagToggle, LegalForm, MessageModeration, PayoutToggle, RecheckButton, ReportActions, SuspendButtons } from "./client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false } };

const TABS = ["reports", "users", "messages", "payments", "payouts", "settings"] as const;
type Tab = (typeof TABS)[number];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "reports";
  const q = (sp.q ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);
  const db = createServiceClient();

  return (
    <div className="min-h-screen">
      <header className="border-b border-plum-100 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3"><Logo /><Badge tone="warn">Admin</Badge></div>
          <Link href="/dashboard" className="text-sm font-semibold text-plum underline">My dashboard</Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <nav aria-label="Admin sections" className="-mx-4 flex gap-2 overflow-x-auto px-4">
          {TABS.map((t) => (
            <Link key={t} href={`/admin?tab=${t}`} aria-current={t === tab ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold capitalize", t === tab ? "bg-plum text-white" : "bg-white text-plum ring-1 ring-plum-100")}>
              {t}
            </Link>
          ))}
        </nav>

        {tab === "reports" && <Reports db={db} />}
        {tab === "users" && <Users db={db} q={q} />}
        {tab === "messages" && <Messages db={db} />}
        {tab === "payments" && <Payments db={db} />}
        {tab === "payouts" && <Payouts db={db} />}
        {tab === "settings" && <Settings db={db} />}
      </main>
    </div>
  );
}

type DB = ReturnType<typeof createServiceClient>;

async function Reports({ db }: { db: DB }) {
  const { data } = await db
    .from("reports")
    .select("id, reason, details, status, created_at, message_id, celebration_id, celebrations(id, title, is_suspended, profiles:owner_id(username)), messages(id, body, moderation_status)")
    .in("status", ["open", "reviewing"])
    .order("created_at", { ascending: true })
    .limit(100);
  if (!data?.length) return <Alert tone="success">No open reports. 🎉</Alert>;
  return (
    <ul className="space-y-3">
      {data.map((r) => {
        const c = r.celebrations as unknown as { id: string; title: string; is_suspended: boolean; profiles: { username: string | null } | null } | null;
        const m = r.messages as unknown as { id: string; body: string; moderation_status: string } | null;
        return (
          <li key={r.id} className="card space-y-2 py-4">
            <div className="flex flex-wrap items-center gap-2"><Badge tone="bad">{r.reason}</Badge><Badge>{r.status}</Badge>
              <span className="text-xs text-ink-muted">{new Date(r.created_at).toLocaleString("en-NG")}</span></div>
            {c && <p className="text-sm">Page: <a className="font-semibold underline" href={`/u/${c.profiles?.username ?? ""}`} target="_blank">{c.title}</a> (@{c.profiles?.username})</p>}
            {m && <blockquote className="rounded-xl bg-cream-100 p-3 text-sm">{m.body}</blockquote>}
            {r.details && <p className="text-sm text-ink-muted">“{r.details}”</p>}
            <div className="flex flex-wrap items-center gap-3">
              <ReportActions id={r.id} />
              {m && <MessageModeration id={m.id} hidden={m.moderation_status === "hidden_by_admin"} />}
              {c && <SuspendButtons kind="celebration" id={c.id} suspended={c.is_suspended} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

async function Users({ db, q }: { db: DB; q: string }) {
  let query = db.from("profiles").select("id, username, display_name, is_suspended, created_at, celebrations(id, title, is_published, is_suspended)").order("created_at", { ascending: false }).limit(50);
  if (q) query = query.ilike("username", `%${q}%`);
  const { data } = await query;
  return (
    <div className="space-y-4">
      <form className="flex gap-2" action="/admin">
        <input type="hidden" name="tab" value="users" />
        <label htmlFor="q" className="sr-only">Search username</label>
        <input id="q" name="q" defaultValue={q} className="input max-w-xs" placeholder="Search username" />
        <button className="rounded-full bg-plum px-4 text-sm font-semibold text-white">Search</button>
      </form>
      <ul className="space-y-3">
        {(data ?? []).map((p) => {
          const c = (p.celebrations as unknown as Array<{ id: string; title: string; is_published: boolean; is_suspended: boolean }> | null)?.[0];
          return (
            <li key={p.id} className="card space-y-2 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-plum">{p.display_name}</span>
                <span className="text-sm text-ink-muted">@{p.username ?? "—"}</span>
                {p.is_suspended && <Badge tone="bad">User suspended</Badge>}
                {c && (c.is_published ? <Badge tone="good">Published</Badge> : <Badge>Draft</Badge>)}
                {c?.is_suspended && <Badge tone="bad">Page suspended</Badge>}
              </div>
              {c && <p className="text-sm">{c.title}</p>}
              <div className="flex flex-wrap gap-3">
                <SuspendButtons kind="profile" id={p.id} suspended={p.is_suspended} />
                {c && <SuspendButtons kind="celebration" id={c.id} suspended={c.is_suspended} />}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

async function Messages({ db }: { db: DB }) {
  const { data } = await db
    .from("messages")
    .select("id, body, author_name, is_anonymous, visibility, moderation_status, created_at, profiles:recipient_id(username)")
    .eq("visibility", "public").eq("awaiting_payment", false)
    .order("created_at", { ascending: false }).limit(100);
  return (
    <ul className="space-y-3">
      {(data ?? []).map((m) => (
        <li key={m.id} className="card flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm">{m.body}</p>
            <p className="mt-1 text-xs text-ink-muted">— {m.is_anonymous ? "Anonymous" : m.author_name ?? "—"} on @{(m.profiles as unknown as { username: string } | null)?.username}</p>
          </div>
          <MessageModeration id={m.id} hidden={m.moderation_status === "hidden_by_admin"} />
        </li>
      ))}
    </ul>
  );
}

async function Payments({ db }: { db: DB }) {
  const [{ data: gifts }, { data: review }, { data: counts }] = await Promise.all([
    db.from("gifts").select("id, reference, amount_kobo, status, payment_mode, created_at, profiles:recipient_id(username)").order("created_at", { ascending: false }).limit(60),
    db.from("payment_records").select("reference, expected_amount_kobo, paid_amount_kobo, paid_currency, failure_reason, status").eq("needs_review", true).limit(50),
    db.from("gifts").select("status"),
  ]);
  const tally = new Map<string, number>();
  for (const g of counts ?? []) tally.set(g.status, (tally.get(g.status) ?? 0) + 1);
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries(STATUS_LABELS).map(([k, v]) => (
          <div key={k} className="card py-4"><p className="text-xs text-ink-muted">{v.label}</p><p className="text-2xl font-extrabold text-plum">{tally.get(k) ?? 0}</p></div>
        ))}
      </section>
      {review && review.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold text-red-700">Verification mismatches — investigate</h2>
          <ul className="space-y-2">
            {review.map((r) => (
              <li key={r.reference} className="card py-3 text-sm">
                <p className="font-mono">{r.reference}</p>
                <p>Expected {formatNaira(Number(r.expected_amount_kobo))}, paid {r.paid_amount_kobo != null ? formatNaira(Number(r.paid_amount_kobo)) : "—"} {r.paid_currency ?? ""}</p>
                <p className="text-red-700">{r.failure_reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-plum">Recent gift attempts</h2>
        <div className="overflow-x-auto rounded-xl2 bg-white shadow-soft">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-cream-100 text-xs uppercase text-ink-muted"><tr>
              <th className="px-4 py-2">Reference</th><th className="px-4 py-2">Creator</th><th className="px-4 py-2">Amount</th><th className="px-4 py-2">Mode</th><th className="px-4 py-2">Status</th><th className="px-4 py-2"></th>
            </tr></thead>
            <tbody>
              {(gifts ?? []).map((g) => {
                const s = STATUS_LABELS[g.status as GiftStatus];
                return (
                  <tr key={g.id} className="border-t border-plum-100">
                    <td className="px-4 py-2 font-mono text-xs">{g.reference}</td>
                    <td className="px-4 py-2">@{(g.profiles as unknown as { username: string } | null)?.username}</td>
                    <td className="px-4 py-2">{formatNaira(Number(g.amount_kobo))}</td>
                    <td className="px-4 py-2">{g.payment_mode === "bank_transfer" ? "Transfer" : g.payment_mode === "creator_link" ? "Link" : "Paystack"}</td>
                    <td className="px-4 py-2"><Badge tone={s.tone}>{s.label}</Badge></td>
                    <td className="px-4 py-2">{g.payment_mode === "platform_split" && ["pending", "abandoned", "failed"].includes(g.status) && <RecheckButton reference={g.reference} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

async function Payouts({ db }: { db: DB }) {
  const { data } = await db
    .from("creator_payment_methods")
    .select("owner_id, paystack_subaccount_code, subaccount_status, settlement_bank_name, settlement_account_name, settlement_account_last4, payout_updated_at, profiles:owner_id(username, display_name)")
    .not("paystack_subaccount_code", "is", null)
    .order("payout_updated_at", { ascending: false })
    .limit(100);
  return (
    <div className="space-y-4">
      <Alert tone="info">
        Creators connect payout accounts themselves: Paystack resolves the account name, the creator confirms it, and a Paystack subaccount is created.
        Watch for account names that don&apos;t match the creator, or recent changes on busy pages. Pausing also deactivates the subaccount at Paystack.
      </Alert>
      {!data?.length ? <Alert tone="success">No payout accounts connected yet.</Alert> : (
        <ul className="space-y-3">
          {data.map((m) => {
            const p = m.profiles as unknown as { username: string | null; display_name: string } | null;
            return (
              <li key={m.owner_id} className="card flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="font-semibold text-plum">{p?.display_name} <span className="text-sm text-ink-muted">@{p?.username ?? "—"}</span>{" "}
                    <Badge tone={m.subaccount_status === "verified" ? "good" : "bad"}>{m.subaccount_status === "verified" ? "active" : "paused"}</Badge></p>
                  <p className="text-sm">Account name: <strong>{m.settlement_account_name ?? "—"}</strong></p>
                  <p className="text-xs text-ink-muted">{m.settlement_bank_name} ••••{m.settlement_account_last4} · {m.paystack_subaccount_code}
                    {m.payout_updated_at ? ` · changed ${new Date(m.payout_updated_at).toLocaleString("en-NG")}` : ""}</p>
                </div>
                <PayoutToggle ownerId={m.owner_id} paused={m.subaccount_status !== "verified"} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

async function Settings({ db }: { db: DB }) {
  const env = getServerEnv();
  const [{ data: flags }, { data: legal }] = await Promise.all([
    db.from("feature_flags").select("key, enabled, description").order("key"),
    db.from("legal_pages").select("slug, title, body").order("slug"),
  ]);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-plum">Payment feature flags</h2>
        <Alert tone={env.SPLIT_PAYMENTS_APPROVED ? "info" : "warn"}>
          Server approval for live split payments: <strong>{env.SPLIT_PAYMENTS_APPROVED ? "granted" : "not granted"}</strong>{env.PAYSTACK_TEST_MODE ? " (test key: split payments can be tested now)" : ""}.
          Paystack secret key: <strong>{env.PAYSTACK_SECRET_KEY ? (env.PAYSTACK_SECRET_KEY.startsWith("sk_live_") ? "live" : "test") : "missing"}</strong>.
        </Alert>
        <ul className="space-y-3">
          {(flags ?? []).map((f) => (
            <li key={f.key} className="card flex items-start justify-between gap-4 py-4">
              <div><p className="font-mono text-sm font-semibold">{f.key} {f.enabled ? <Badge tone="good">on</Badge> : <Badge>off</Badge>}</p><p className="text-sm text-ink-muted">{f.description}</p></div>
              <FlagToggle flag={f.key} enabled={f.enabled} />
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-plum">Legal pages</h2>
        {(legal ?? []).map((l) => <div key={l.slug} className="card"><LegalForm slug={l.slug} title={l.title} body={l.body} /></div>)}
      </section>
    </div>
  );
}
