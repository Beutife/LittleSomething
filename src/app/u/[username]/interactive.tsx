"use client";

import { useRef, useState } from "react";
import { Alert, Badge, Button, Field, Progress, cn } from "@/components/ui";
import { MIN_GIFT_KOBO, SUGGESTED_AMOUNTS_NAIRA, formatNaira, nairaToKobo, progressPercent } from "@/lib/money";
import { splitBreakdown } from "@/lib/fees";
import { openPaystackPopup } from "@/lib/paystack/popup";

export interface PublicWishlistItem {
  id: string; name: string; description: string | null; image_url: string | null; target_amount_kobo: number;
  external_url: string | null; priority: number | null; raised_kobo: number; contributor_count: number;
}
export interface PublicGoal {
  id: string; title: string; description: string | null; target_amount_kobo: number; deadline: string | null;
  raised_kobo: number; contributor_count: number;
}
export interface PublicMessage { id: string; author_name: string | null; is_anonymous: boolean; body: string; created_at: string }

type Tab = "gift" | "wishlist" | "note" | "surprise";
type Kind = "gift" | "wishlist" | "goal" | "surprise";

interface Props {
  username: string;
  displayName: string;
  paymentMode: "bank_transfer" | "creator_link" | "platform_split" | null;
  /** LittleSomething's share of each gift, in percent. */
  platformPercent: number;
  wishlist: PublicWishlistItem[];
  goals: PublicGoal[];
  initialWall: PublicMessage[];
}

const TABS: { id: Tab; label: string; emoji: string }[] = [
  { id: "gift", label: "Send a gift", emoji: "🎁" },
  { id: "wishlist", label: "Buy me something", emoji: "🛍️" },
  { id: "note", label: "Leave a note", emoji: "💌" },
  { id: "surprise", label: "Surprise me", emoji: "✨" },
];

async function postJson<T>(url: string, body: unknown): Promise<T & { ok: boolean; error?: string }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ ok: false, error: "Network error. Please try again." }));
  return data;
}

export function CelebrationInteractive(props: Props) {
  const [tab, setTab] = useState<Tab>("gift");
  const [target, setTarget] = useState<{ kind: Kind; id?: string; label?: string }>({ kind: "gift" });
  const [wall, setWall] = useState(props.initialWall);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstName = props.displayName.split(" ")[0] ?? props.displayName;

  function choose(kind: Kind, id?: string, label?: string) {
    setTarget({ kind, id, label });
    setTab(kind === "goal" ? "wishlist" : (kind as Tab));
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-8 sm:px-6">
      {/* Participation panel */}
      <section ref={panelRef} aria-labelledby="participate-heading" className="card -mt-16 scroll-mt-4">
        <h2 id="participate-heading" className="sr-only">Celebrate {props.displayName}</h2>
        <div role="tablist" aria-label="Ways to celebrate" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TABS.map((t) => (
            <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} aria-controls="participate-panel"
              onClick={() => { setTab(t.id); setTarget(t.id === "wishlist" ? { kind: "wishlist" } : { kind: t.id as Kind }); }}
              className={cn("flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-sm font-semibold transition",
                tab === t.id ? "bg-coral-deep text-white shadow-sm" : "bg-cream-100 text-plum hover:bg-coral-100")}>
              <span aria-hidden className="text-xl">{t.emoji}</span>{t.label}
            </button>
          ))}
        </div>

        <div id="participate-panel" role="tabpanel" className="mt-6">
          {tab === "note" ? (
            <NoteForm username={props.username} firstName={firstName}
              onPosted={(m) => m && setWall((w) => [m, ...w])} />
          ) : tab === "wishlist" && !target.id ? (
            <WishlistPicker wishlist={props.wishlist} goals={props.goals} onPick={choose} />
          ) : props.paymentMode ? (
            <GiftForm key={`${target.kind}-${target.id ?? ""}`} {...props} firstName={firstName}
              kind={tab === "surprise" ? "surprise" : target.kind === "gift" && tab === "gift" ? "gift" : target.kind}
              targetId={target.id} targetLabel={target.label}
              onClearTarget={() => setTarget({ kind: "wishlist" })} />
          ) : (
            <Alert tone="info">
              {props.displayName} hasn&apos;t switched on gifts yet. You can still <button className="font-semibold underline" onClick={() => setTab("note")}>leave a note</button> 💌
            </Alert>
          )}
        </div>
      </section>

      {/* Wishlist */}
      {props.wishlist.length > 0 && (
        <section aria-labelledby="wishlist-heading" className="space-y-4">
          <h2 id="wishlist-heading" className="text-2xl font-extrabold text-plum">Wishlist</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {props.wishlist.map((item) => {
              const pct = progressPercent(item.raised_kobo, item.target_amount_kobo);
              return (
                <article key={item.id} className="card flex flex-col gap-3">
                  {item.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image_url} alt="" className="aspect-[4/3] w-full rounded-xl object-cover" loading="lazy" />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-plum">{item.name}</h3>
                    {item.priority === 1 && <Badge tone="warn">Top wish</Badge>}
                  </div>
                  {item.description && <p className="text-sm text-ink-muted">{item.description}</p>}
                  <Progress percent={pct} label={`${item.name} progress`} />
                  <p className="text-sm text-ink-muted">
                    <span className="font-semibold text-plum">{formatNaira(item.raised_kobo)}</span> of {formatNaira(item.target_amount_kobo)} · {item.contributor_count} {item.contributor_count === 1 ? "contribution" : "contributions"}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    {props.paymentMode && pct < 100 && (
                      <Button onClick={() => choose("wishlist", item.id, item.name)}>Chip in</Button>
                    )}
                    {item.external_url && (
                      <a href={item.external_url} target="_blank" rel="noopener noreferrer nofollow"
                        className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-plum ring-1 ring-plum-100 hover:bg-plum-100">
                        View at store <span aria-hidden>&nbsp;↗</span><span className="sr-only">(opens the seller&apos;s website)</span>
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted">Store links open the seller&apos;s own website. LittleSomething doesn&apos;t buy, ship or deliver items — contributions go to {firstName}.</p>
        </section>
      )}

      {/* Goals */}
      {props.goals.length > 0 && (
        <section aria-labelledby="goals-heading" className="space-y-4">
          <h2 id="goals-heading" className="text-2xl font-extrabold text-plum">Group gifts</h2>
          {props.goals.map((g) => {
            const pct = progressPercent(g.raised_kobo, g.target_amount_kobo);
            return (
              <article key={g.id} className="card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-lg font-bold text-plum">{g.title}</h3>
                  <span className="text-sm font-semibold text-coral-600">{pct}%</span>
                </div>
                {g.description && <p className="text-sm text-ink-muted">{g.description}</p>}
                <Progress percent={pct} label={`${g.title} progress`} />
                <p className="text-sm text-ink-muted">
                  <span className="font-semibold text-plum">{formatNaira(g.raised_kobo)}</span> raised of {formatNaira(g.target_amount_kobo)} by {g.contributor_count} {g.contributor_count === 1 ? "person" : "people"}
                </p>
                {props.paymentMode && pct < 100 && <Button onClick={() => choose("goal", g.id, g.title)}>Contribute</Button>}
              </article>
            );
          })}
          <p className="text-xs text-ink-muted">Progress only includes confirmed contributions.</p>
        </section>
      )}

      {/* Wall */}
      <section aria-labelledby="wall-heading" className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 id="wall-heading" className="text-2xl font-extrabold text-plum">Celebration wall</h2>
          <button type="button" className="text-sm font-semibold text-coral-600 hover:underline" onClick={() => { setTab("note"); panelRef.current?.scrollIntoView({ behavior: "smooth" }); }}>
            Write a note
          </button>
        </div>
        {wall.length === 0 ? (
          <div className="card text-center text-ink-muted">Be the first to leave {firstName} a lovely message 💛</div>
        ) : (
          <ul className="columns-1 gap-4 sm:columns-2">
            {wall.map((m) => (
              <li key={m.id} className="card mb-4 break-inside-avoid">
                <p className="whitespace-pre-line text-ink">{m.body}</p>
                <div className="mt-3 flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-semibold text-plum">— {m.is_anonymous || !m.author_name ? "Someone special" : m.author_name}</span>
                  <ReportButton username={props.username} messageId={m.id} compact />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="text-center"><ReportButton username={props.username} /></div>
    </div>
  );
}

function WishlistPicker({ wishlist, goals, onPick }: {
  wishlist: PublicWishlistItem[]; goals: PublicGoal[]; onPick: (k: Kind, id: string, label: string) => void;
}) {
  const open = [
    ...wishlist.filter((w) => w.raised_kobo < w.target_amount_kobo).map((w) => ({ kind: "wishlist" as const, id: w.id, label: w.name, w })),
    ...goals.filter((g) => g.raised_kobo < g.target_amount_kobo).map((g) => ({ kind: "goal" as const, id: g.id, label: g.title, w: g })),
  ];
  if (open.length === 0) return <p className="text-center text-ink-muted">There&apos;s nothing on the wishlist right now — try “Send a gift” or “Surprise me” instead.</p>;
  return (
    <div className="space-y-3">
      <p className="font-semibold text-plum">What would you like to chip in for?</p>
      <ul className="space-y-2">
        {open.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => onPick(o.kind, o.id, o.label)}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-cream-100 px-4 py-3 text-left hover:bg-coral-100">
              <span className="font-semibold text-plum">{o.label}</span>
              <span className="shrink-0 text-xs text-ink-muted">{formatNaira(o.w.raised_kobo)} / {formatNaira(o.w.target_amount_kobo)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type GiftStage =
  | { s: "form" }
  | { s: "confirm"; amountKobo: number }
  | { s: "redirecting" }
  | { s: "paying"; reference: string; amountKobo: number }
  | { s: "verifying"; reference: string; amountKobo: number }
  | { s: "thanks"; amountKobo: number }
  | { s: "unconfirmed"; reference: string; amountKobo: number }
  | { s: "external"; paymentUrl: string; reference: string; claimToken: string; amountKobo: number }
  | { s: "transfer"; bank: { bankName: string; accountNumber: string; accountName: string }; code: string; reference: string; claimToken: string; amountKobo: number }
  | { s: "reported"; transfer?: boolean };

function GiftForm(p: Props & { firstName: string; kind: Kind; targetId?: string; targetLabel?: string; onClearTarget: () => void }) {
  const [startedAt] = useState(() => Date.now());
  const [stage, setStage] = useState<GiftStage>({ s: "form" });
  const [amount, setAmount] = useState("1000");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [message, setMessage] = useState("");
  const [messagePublic, setMessagePublic] = useState(true);
  const [honeypot, setHoneypot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const split = p.paymentMode === "platform_split";
  const transfer = p.paymentMode === "bank_transfer";

  const heading = p.kind === "surprise"
    ? `Surprise ${p.firstName} with something flexible ✨`
    : p.targetLabel ? `Chip in for “${p.targetLabel}”` : `Send ${p.firstName} a gift 🎁`;

  function review(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const kobo = nairaToKobo(amount);
    if (kobo === null) return setError("Enter an amount in naira, e.g. 2000");
    if (kobo < MIN_GIFT_KOBO) return setError("The smallest gift is ₦100");
    if (split && !/^\S+@\S+\.\S+$/.test(email)) return setError("Paystack needs your email to send a receipt");
    setStage({ s: "confirm", amountKobo: kobo });
  }

  async function pay(amountKobo: number) {
    setBusy(true);
    setError(null);
    const res = await postJson<{
      mode: string; accessCode?: string; authorizationUrl?: string; paymentUrl?: string; reference: string; claimToken?: string;
      transferCode?: string; bank?: { bankName: string; accountNumber: string; accountName: string };
    }>(
      "/api/gifts",
      {
        username: p.username, kind: p.kind, target_id: p.targetId, amount: (amountKobo / 100).toFixed(2),
        supporter_name: anonymous ? "" : name, supporter_email: email, is_anonymous: anonymous,
        message, message_public: messagePublic, website: honeypot, started_at: startedAt,
      },
    );
    setBusy(false);
    if (!res.ok) { setStage({ s: "form" }); return setError(res.error ?? "Something went wrong"); }
    if (res.mode === "platform_split" && res.accessCode) {
      const reference = res.reference;
      setStage({ s: "paying", reference, amountKobo });
      try {
        await openPaystackPopup(res.accessCode, {
          // The popup's "success" is only a hint: the server verifies with Paystack.
          onSuccess: () => void confirmPayment(reference, amountKobo),
          onCancel: () => { setStage({ s: "confirm", amountKobo }); setError("Payment cancelled — no money was taken."); },
          onError: () => { if (res.authorizationUrl) { setStage({ s: "redirecting" }); window.location.assign(res.authorizationUrl); } },
        });
      } catch {
        // Popup script blocked or offline: use Paystack's hosted page instead.
        if (res.authorizationUrl) { setStage({ s: "redirecting" }); window.location.assign(res.authorizationUrl); }
      }
      return;
    }
    if (res.mode === "bank_transfer" && res.bank && res.claimToken && res.transferCode) {
      setStage({ s: "transfer", bank: res.bank, code: res.transferCode, reference: res.reference, claimToken: res.claimToken, amountKobo });
      return;
    }
    if (res.mode === "creator_link" && res.paymentUrl && res.claimToken) {
      setStage({ s: "external", paymentUrl: res.paymentUrl, reference: res.reference, claimToken: res.claimToken, amountKobo });
    }
  }

  /** Ask our server (which asks Paystack) whether the payment really succeeded. */
  async function confirmPayment(reference: string, amountKobo: number) {
    setStage({ s: "verifying", reference, amountKobo });
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await postJson<{ status: string }>("/api/payments/verify", { reference });
      if (res.ok && res.status === "verified") { setStage({ s: "thanks", amountKobo }); return; }
      if (res.ok && (res.status === "failed" || res.status === "abandoned")) {
        setStage({ s: "confirm", amountKobo });
        setError("Paystack didn't confirm this payment. If you were charged, it will be reversed by your bank.");
        return;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
    setStage({ s: "unconfirmed", reference, amountKobo });
  }

  async function reportPaid(ref: string, token: string) {
    setBusy(true);
    const res = await postJson<{ status: string }>("/api/gifts/report", { reference: ref, claim_token: token });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Could not record that. Please try again.");
    setStage({ s: "reported", transfer: stage.s === "transfer" });
  }

  if (stage.s === "redirecting") return <Alert tone="info">Taking you to Paystack to complete your payment securely…</Alert>;
  if (stage.s === "paying") return <Alert tone="info">Complete your payment in the Paystack window. Don&apos;t close this page.</Alert>;
  if (stage.s === "verifying") return <Alert tone="info">Confirming your payment with Paystack…</Alert>;
  if (stage.s === "thanks") {
    return (
      <div className="space-y-2 text-center">
        <p aria-hidden className="text-4xl">🎉</p>
        <h3 className="text-xl font-bold text-plum">Thank you! Your gift was received</h3>
        <p className="text-ink-muted">Paystack confirmed your {formatNaira(stage.amountKobo)} gift. You just made {p.firstName}&apos;s day.</p>
      </div>
    );
  }
  if (stage.s === "unconfirmed") {
    return (
      <div className="space-y-3">
        <Alert tone="warn">Paystack is still processing your payment. Please don&apos;t pay again — it will show on {p.firstName}&apos;s page once confirmed.</Alert>
        <Button variant="ghost" onClick={() => confirmPayment(stage.reference, stage.amountKobo)}>Check again</Button>
        <p className="text-xs text-ink-muted">Reference: {stage.reference}</p>
      </div>
    );
  }

  if (stage.s === "reported") {
    return (
      <div className="space-y-2 text-center">
        <p aria-hidden className="text-4xl">🎉</p>
        <h3 className="text-xl font-bold text-plum">Thank you!</h3>
        <p className="text-ink-muted">
          We&apos;ve let {p.firstName} know. Your gift will show as received once {p.firstName} sees it in {stage.transfer ? "their bank account" : "their Paystack account"}{message ? ", and your note will appear on the wall" : ""}.
        </p>
      </div>
    );
  }

  if (stage.s === "transfer") {
    const st = stage;
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-plum">Send {formatNaira(st.amountKobo)} to {p.firstName}</h3>
        <p className="text-sm text-ink-muted">Open your bank app and make a transfer to:</p>
        <dl className="divide-y divide-plum-100 rounded-xl bg-cream-100 px-4 text-sm">
          <CopyRow label="Amount" value={(st.amountKobo / 100).toFixed(st.amountKobo % 100 ? 2 : 0)} display={formatNaira(st.amountKobo)} />
          <CopyRow label="Account number" value={st.bank.accountNumber} big />
          <div className="flex items-center justify-between gap-3 py-3"><dt className="text-ink-muted">Bank</dt><dd className="text-right font-semibold text-plum">{st.bank.bankName}</dd></div>
          <div className="flex items-center justify-between gap-3 py-3"><dt className="text-ink-muted">Account name</dt><dd className="text-right font-semibold text-plum">{st.bank.accountName}</dd></div>
          <CopyRow label="Transfer note" value={st.code} />
        </dl>
        <Alert tone="info">
          Check that your bank app shows the name <strong>{st.bank.accountName}</strong> before you send. The money goes straight to {p.firstName} — LittleSomething never touches it and charges nothing.
        </Alert>
        {error && <Alert tone="error">{error}</Alert>}
        <Button className="w-full text-base" disabled={busy} onClick={() => reportPaid(st.reference, st.claimToken)}>
          {busy ? "Saving…" : "I've sent it"}
        </Button>
        <button type="button" className="w-full text-center text-sm text-ink-muted underline" onClick={() => setStage({ s: "form" })}>
          Changed my mind
        </button>
      </div>
    );
  }

  if (stage.s === "external") {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-plum">Almost done — pay on {p.firstName}&apos;s Paystack page</h3>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
          <li>Open {p.firstName}&apos;s own Paystack payment page below.</li>
          <li>Enter <strong>{formatNaira(stage.amountKobo)}</strong> if asked, and complete payment there.</li>
          <li>Come back here and tap <strong>“I&apos;ve paid”</strong>.</li>
        </ol>
        <Alert tone="info">
          This payment goes straight to {p.firstName}&apos;s Paystack account, not to LittleSomething. Any fees are set by Paystack and shown on that page before you pay.
        </Alert>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href={stage.paymentUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-coral-deep px-5 font-semibold text-white hover:bg-coral-600">
            Open payment page ↗
          </a>
          <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => reportPaid(stage.reference, stage.claimToken)}>
            {busy ? "Saving…" : "I've paid"}
          </Button>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-xs text-ink-muted">Reference: {stage.reference}</p>
      </div>
    );
  }

  if (stage.s === "confirm") {
    const fees = splitBreakdown(stage.amountKobo, p.platformPercent);
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-plum">Check your gift</h3>
        <dl className="divide-y divide-plum-100 rounded-xl bg-cream-100 px-4 text-sm">
          <div className="flex justify-between py-3"><dt>Gift for {p.firstName}{p.targetLabel ? ` (${p.targetLabel})` : ""}</dt><dd className="font-semibold">{formatNaira(stage.amountKobo)}</dd></div>
          {split ? (
            <>
              <div className="flex justify-between py-3"><dt>You pay</dt><dd className="font-bold text-plum">{formatNaira(fees.visitorPaysKobo)}</dd></div>
              {fees.bearer === "account" ? (
                <>
                  <div className="flex justify-between py-3 text-ink-muted"><dt>{p.firstName} receives ({100 - fees.percent}%)</dt><dd>{formatNaira(fees.creatorReceivesKobo)}</dd></div>
                  <div className="flex justify-between gap-4 py-3 text-ink-muted"><dt>LittleSomething ({fees.percent}%, covers Paystack&apos;s fees)</dt><dd>{formatNaira(fees.platformFeeKobo)}</dd></div>
                </>
              ) : (
                <>
                  <div className="flex justify-between gap-4 py-3 text-ink-muted"><dt>Paystack&apos;s processing fee (about, taken from {p.firstName}&apos;s share)</dt><dd>{formatNaira(fees.estimatedPaystackFeeKobo, { showKobo: true })}</dd></div>
                  <div className="flex justify-between py-3 text-ink-muted"><dt>{p.firstName} receives (about)</dt><dd>{formatNaira(fees.creatorReceivesKobo, { showKobo: true })}</dd></div>
                  <div className="py-3 text-xs text-ink-muted">LittleSomething is free — we take nothing.</div>
                </>
              )}
              <div className="py-3 text-xs text-ink-muted">No extra charges are added. Card, bank transfer and USSD payments are handled securely by Paystack.</div>
            </>
          ) : (
            transfer ? (
              <div className="py-3 text-ink-muted">You&apos;ll send this by bank transfer straight to {p.firstName}&apos;s account. LittleSomething is free and adds no charges — your bank may apply its usual transfer fee.</div>
            ) : (
              <div className="py-3 text-ink-muted">You&apos;ll pay on {p.firstName}&apos;s own Paystack page. Any fee is shown there before you confirm. LittleSomething adds no charges.</div>
            )
          )}
        </dl>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button variant="ghost" className="flex-1" onClick={() => setStage({ s: "form" })} disabled={busy}>Back</Button>
          <Button className="flex-1" onClick={() => pay(stage.amountKobo)} disabled={busy} aria-busy={busy}>
            {busy ? "Starting…" : split ? "Pay securely with Paystack" : transfer ? "Show bank details" : "Continue to payment page"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={review} className="space-y-5" noValidate>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-bold text-plum">{heading}</h3>
        {p.targetId && <button type="button" onClick={p.onClearTarget} className="text-sm text-coral-600 underline">Change</button>}
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-plum">Choose an amount</legend>
        <div className="grid grid-cols-3 gap-2">
          {SUGGESTED_AMOUNTS_NAIRA.map((a) => (
            <button key={a} type="button" onClick={() => setAmount(String(a))} aria-pressed={amount === String(a)}
              className={cn("min-h-11 rounded-full text-sm font-semibold transition",
                amount === String(a) ? "bg-plum text-white" : "bg-coral-100 text-coral-600 hover:bg-coral/20")}>
              ₦{a.toLocaleString("en-NG")}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <label htmlFor="amount" className="sr-only">Custom amount in naira</label>
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-plum">₦</span>
            <input id="amount" inputMode="decimal" className="input pl-9" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Other amount" />
          </div>
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" name="supporter_name">
          <input id="supporter_name" className="input" maxLength={60} value={name} disabled={anonymous} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </Field>
        <Field label={split ? "Email (for your Paystack receipt)" : "Email (optional)"} name="supporter_email" hint="Never shown publicly">
          <input id="supporter_email" type="email" className="input" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-coral" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
        Send anonymously
      </label>

      <Field label="Add a note (optional)" name="gift_message">
        <textarea id="gift_message" className="input min-h-24" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={`Happy celebrations, ${p.firstName}!`} />
      </Field>
      {message && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-coral" checked={!messagePublic} onChange={(e) => setMessagePublic(!e.target.checked)} />
          Keep my note private (only {p.firstName} sees it)
        </label>
      )}
      {/* Honeypot: hidden from people, tempting for bots */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" className="w-full text-base">Review gift</Button>
    </form>
  );
}

function NoteForm({ username, firstName, onPosted }: { username: string; firstName: string; onPosted: (m: PublicMessage | null) => void }) {
  const [startedAt] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | "public" | "private">(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = String(f.get("body") ?? "").trim();
    if (!body) return setError("Write a short note first");
    const visibility = f.get("private") ? "private" : "public";
    const anonymous = !!f.get("anonymous");
    setBusy(true);
    setError(null);
    const res = await postJson<{ message: PublicMessage & { visibility: string } }>("/api/notes", {
      username, body, visibility, is_anonymous: anonymous, author_name: anonymous ? "" : String(f.get("author_name") ?? ""),
      website: String(f.get("website") ?? ""), started_at: startedAt,
    });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Could not send your note");
    setDone(visibility);
    onPosted(visibility === "public" ? res.message : null);
  }

  if (done) {
    return (
      <div className="space-y-2 text-center">
        <p aria-hidden className="text-4xl">💌</p>
        <h3 className="text-xl font-bold text-plum">Note sent!</h3>
        <p className="text-ink-muted">{done === "public" ? "It's on the celebration wall below." : `Only ${firstName} will see it.`}</p>
        <Button variant="ghost" onClick={() => setDone(null)}>Write another</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <h3 className="text-lg font-bold text-plum">Leave {firstName} a note — free 💌</h3>
      <Field label="Your message" name="body">
        <textarea id="body" name="body" className="input min-h-28" maxLength={500} required placeholder="Congratulations! So proud of you…" />
      </Field>
      <Field label="Your name" name="author_name">
        <input id="author_name" name="author_name" className="input" maxLength={60} autoComplete="name" />
      </Field>
      <div className="flex flex-col gap-2 text-sm sm:flex-row sm:gap-6">
        <label className="flex items-center gap-2"><input type="checkbox" name="anonymous" className="h-5 w-5 accent-coral" /> Post anonymously</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="private" className="h-5 w-5 accent-coral" /> Private (only {firstName} sees it)</label>
      </div>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" className="w-full" disabled={busy} aria-busy={busy}>{busy ? "Sending…" : "Send note"}</Button>
    </form>
  );
}

function ReportButton({ username, messageId, compact }: { username: string; messageId?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("busy");
    const res = await postJson("/api/reports", {
      username, message_id: messageId, reason: f.get("reason"), details: String(f.get("details") ?? ""), website: "", started_at: startedAt,
    });
    setState(res.ok ? "done" : "error");
  }

  if (state === "done") return <span className="text-xs text-ink-muted">Thanks — our team will review it.</span>;
  if (!open) {
    return (
      <button type="button" onClick={() => { setOpen(true); setStartedAt(Date.now()); }}
        className={cn("text-ink-muted hover:text-plum hover:underline", compact ? "text-xs" : "text-sm")}>
        {messageId ? "Report" : "Report this page"}
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-2 w-full space-y-2 rounded-xl bg-cream-100 p-3 text-left text-sm">
      <label className="block font-semibold text-plum" htmlFor={`reason-${messageId ?? "page"}`}>Why are you reporting this?</label>
      <select id={`reason-${messageId ?? "page"}`} name="reason" className="input py-2" defaultValue="spam">
        <option value="spam">Spam</option><option value="abuse">Abuse or harassment</option><option value="fraud">Fraud or scam</option>
        <option value="impersonation">Impersonation</option><option value="inappropriate">Inappropriate</option><option value="other">Other</option>
      </select>
      <textarea name="details" className="input py-2" maxLength={1000} placeholder="Anything else? (optional)" />
      {state === "error" && <p role="alert" className="text-red-700">Could not send. Please try again later.</p>}
      <div className="flex gap-2">
        <Button type="submit" className="min-h-9 px-4 py-1" disabled={state === "busy"}>Send report</Button>
        <Button type="button" variant="ghost" className="min-h-9 px-4 py-1" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

function CopyRow({ label, value, display, big }: { label: string; value: string; display?: string; big?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); } catch { /* clipboard blocked: the value is still visible */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="flex items-center gap-2">
        <span className={cn("font-semibold text-plum", big && "text-lg tracking-wider")}>{display ?? value}</span>
        <button type="button" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}
          className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-plum ring-1 ring-plum-100 hover:bg-plum-100">
          {copied ? "Copied" : "Copy"}
        </button>
      </dd>
    </div>
  );
}
