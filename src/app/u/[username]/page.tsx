import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { getPaymentFlags } from "@/lib/flags";
import { choosePaymentMode, type CreatorPaymentMethod } from "@/lib/payments/mode";
import { getServerEnv } from "@/lib/env";
import { CelebrationHero } from "./hero";
import { CelebrationInteractive, type PublicGoal, type PublicMessage, type PublicWishlistItem } from "./interactive";
import { SiteFooter } from "@/components/site-chrome";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ username: string }> };

async function load(usernameRaw: string) {
  const username = usernameRaw.toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return null;
  // User-scoped client: RLS decides what is public.
  const supabase = await createSupabaseServerClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, bio, social_links")
    .eq("username", username)
    .maybeSingle();
  if (!profile) return null;
  const { data: celebration } = await supabase
    .from("celebrations")
    .select("id, type, title, description, celebration_date, theme, is_published")
    .eq("owner_id", profile.id)
    .eq("is_published", true)
    .maybeSingle();
  if (!celebration) return null;
  return { supabase, profile, celebration };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const data = await load((await params).username);
  if (!data) return { title: "Page not found" };
  return {
    title: `${data.celebration.title} — ${data.profile.display_name}`,
    description: `Celebrate ${data.profile.display_name} with a gift or a note on LittleSomething.`,
    openGraph: { images: data.profile.avatar_url ? [data.profile.avatar_url] : [] },
  };
}

export default async function PublicPage({ params }: Params) {
  const data = await load((await params).username);
  if (!data) notFound();
  const { supabase, profile, celebration } = data;

  const [wishlistRes, goalsRes, wallRes] = await Promise.all([
    supabase
      .from("wishlist_items")
      .select("id, name, description, image_url, target_amount_kobo, external_url, priority, raised_kobo, contributor_count")
      .eq("celebration_id", celebration.id)
      .eq("is_active", true)
      .order("priority", { ascending: true, nullsFirst: false })
      .order("sort_order"),
    supabase
      .from("gift_goals")
      .select("id, title, description, target_amount_kobo, deadline, raised_kobo, contributor_count")
      .eq("celebration_id", celebration.id)
      .eq("is_active", true)
      .order("created_at"),
    supabase
      .from("messages")
      .select("id, author_name, is_anonymous, body, created_at")
      .eq("celebration_id", celebration.id)
      .eq("visibility", "public")
      .order("created_at", { ascending: false })
      .limit(60),
  ]);

  // Payment availability is decided server-side; the payment link itself is
  // only revealed after a gift record has been created.
  const { data: method } = await createServiceClient()
    .from("creator_payment_methods")
    .select("paystack_payment_link, paystack_subaccount_code, subaccount_status, transfer_bank_name, transfer_account_number, transfer_account_name")
    .eq("owner_id", profile.id)
    .maybeSingle();
  const mode = choosePaymentMode(await getPaymentFlags(), (method as CreatorPaymentMethod | null) ?? null);


  return (
    <>
      <main id="main" className="min-h-screen">
        <CelebrationHero profile={profile} celebration={celebration} />

        <CelebrationInteractive
          username={profile.username}
          displayName={profile.display_name}
          paymentMode={mode}
          platformPercent={getServerEnv().PLATFORM_FEE_PERCENT}
          wishlist={(wishlistRes.data ?? []) as PublicWishlistItem[]}
          goals={(goalsRes.data ?? []) as PublicGoal[]}
          initialWall={(wallRes.data ?? []) as PublicMessage[]}
        />
        <section aria-labelledby="own-page-heading" className="mx-auto max-w-3xl px-4 pb-4 sm:px-6">
          <div className="card flex flex-col items-center gap-3 bg-plum text-center text-white sm:flex-row sm:justify-between sm:text-left">
            <div>
              <h2 id="own-page-heading" className="text-lg font-bold">Celebrating something too? 🎉</h2>
              <p className="text-sm text-white/85">Create your own free LittleSomething page in two minutes and share your link.</p>
            </div>
            <a href="/auth?mode=signup" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-white px-5 text-sm font-semibold text-plum hover:bg-cream">
              Create my page
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
