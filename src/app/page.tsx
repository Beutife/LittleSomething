import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ButtonLink } from "@/components/ui";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ways = [
  { emoji: "🎁", title: "Send a gift", text: "Any amount from ₦100. Quick, warm and simple." },
  { emoji: "🛍️", title: "Buy me something", text: "Chip in towards a wishlist item, together with friends." },
  { emoji: "💌", title: "Leave a note", text: "Words matter too. Send love without paying anything." },
  { emoji: "✨", title: "Surprise me", text: "A flexible gift for whatever will make the day special." },
];

const occasions = ["Birthdays", "Graduations", "Convocations", "Weddings", "Baby showers", "New jobs", "Business launches"];

export default async function Home() {
  let signedIn = false;
  try {
    signedIn = !!(await getUser()).user;
  } catch {
    signedIn = false;
  }
  return (
    <>
      <SiteHeader signedIn={signedIn} />
      <main id="main">
        <section className="confetti-bg relative overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 md:grid-cols-2 md:pt-20">
            <div className="space-y-6">
              <p className="inline-flex rounded-full bg-coral-100 px-3 py-1 text-sm font-semibold text-coral-600">
                Made for Nigerian celebrations 🇳🇬
              </p>
              <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-plum sm:text-5xl">
                Give a little.<br /><span className="text-coral-deep">Make someone&apos;s day.</span>
              </h1>
              <p className="max-w-lg text-lg text-ink-muted">
                Create a beautiful celebration page in minutes. Share one link, and let friends, family and colleagues send gifts,
                chip in on your wishlist, or leave a heartfelt note.
              </p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/auth?mode=signup" className="px-7 text-base">Create my page — it&apos;s free</ButtonLink>
                <ButtonLink href="#how" variant="ghost">How it works</ButtonLink>
              </div>
              <p className="text-sm text-ink-muted">No account needed to send a gift. Free for everyone — 100% goes to the person you celebrate.</p>
            </div>

            <div aria-hidden className="relative mx-auto w-full max-w-sm">
              <div className="absolute -inset-6 -z-10 rotate-3 rounded-[2rem] bg-gradient-to-br from-apricot/40 via-coral/30 to-plum/30 blur-2xl" />
              <div className="card space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-coral to-apricot text-xl font-bold text-white">B</div>
                  <div>
                    <p className="font-bold text-plum">Beulah&apos;s Convocation 🎓</p>
                    <p className="text-sm text-ink-muted">littlesomething.vercel.app/u/beulah</p>
                  </div>
                </div>
                <div className="rounded-xl bg-cream-100 p-4">
                  <p className="text-sm font-semibold text-plum">Help me get a laptop</p>
                  <div className="mt-2 h-2.5 rounded-full bg-cream-200"><div className="h-full w-3/5 rounded-full bg-gradient-to-r from-coral to-apricot" /></div>
                  <p className="mt-1 text-xs text-ink-muted">₦300,000 of ₦500,000</p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {["₦500", "₦1,000", "₦5,000"].map((a) => (
                    <span key={a} className="rounded-full bg-coral-100 py-2 text-center text-sm font-semibold text-coral-600">{a}</span>
                  ))}
                </div>
                <div className="rounded-xl bg-plum-100 p-3 text-sm text-plum">&ldquo;So proud of you! Enjoy your day 💜&rdquo; — Tolu</div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-3xl font-extrabold text-plum">Four lovely ways to celebrate someone</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ways.map((w) => (
              <div key={w.title} className="card">
                <span aria-hidden className="text-3xl">{w.emoji}</span>
                <h3 className="mt-3 font-bold text-plum">{w.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{w.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="card grid gap-8 md:grid-cols-3">
            {[
              ["1", "Create your page", "Pick a username, add a photo and tell people what you're celebrating."],
              ["2", "Add a wishlist or goal", "List things you'd love, or set a group goal everyone can chip in towards."],
              ["3", "Share your link", "Send it on WhatsApp, Instagram or X. Watch the love roll in."],
            ].map(([n, t, d]) => (
              <div key={n} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-plum font-bold text-white">{n}</span>
                <div>
                  <h3 className="font-bold text-plum">{t}</h3>
                  <p className="mt-1 text-sm text-ink-muted">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12 text-center sm:px-6">
          <h2 className="text-2xl font-extrabold text-plum">For every milestone</h2>
          <ul className="mt-6 flex flex-wrap justify-center gap-2">
            {occasions.map((o) => (
              <li key={o} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-plum shadow-soft">{o}</li>
            ))}
          </ul>
          <p className="mx-auto mt-10 max-w-2xl text-sm text-ink-muted">
            LittleSomething never buys or ships products. Wishlist links open the seller&apos;s own website, and gift money goes to the
            creator&apos;s own bank account by transfer — LittleSomething never holds it and charges nothing.
          </p>
          <ButtonLink href="/auth?mode=signup" className="mt-8 px-8 text-base">Start celebrating</ButtonLink>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
