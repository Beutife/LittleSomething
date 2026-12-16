import { getDashboardContext } from "../data";
import { WishlistCard, WishlistForm, type WishlistRow } from "./client";
import { Alert, ButtonLink, EmptyState } from "@/components/ui";

export default async function WishlistPage() {
  const { supabase, user, celebration } = await getDashboardContext();
  if (!celebration) {
    return <Alert tone="info">Set up your celebration first. <ButtonLink href="/dashboard/profile" variant="ghost" className="ml-2">Go to page setup</ButtonLink></Alert>;
  }
  const { data, error } = await supabase
    .from("wishlist_items")
    .select("id, name, description, image_url, target_amount_kobo, external_url, priority, raised_kobo, contributor_count, is_active")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load wishlist");
  const items = (data ?? []) as WishlistRow[];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-plum">Wishlist</h1>
        <p className="mt-1 text-sm text-ink-muted">Friends can chip in towards each item. LittleSomething doesn&apos;t buy or deliver items — contributions come to you.</p>
      </div>
      <details className="card" open={items.length === 0}>
        <summary className="cursor-pointer text-lg font-bold text-plum">+ Add an item</summary>
        <div className="mt-4"><WishlistForm userId={user.id} /></div>
      </details>
      {items.length === 0 ? (
        <EmptyState emoji="🛍️" title="Your wishlist is empty">Add something you&apos;d love — a laptop, books, a new outfit — and let people chip in.</EmptyState>
      ) : (
        <ul className="space-y-4">{items.map((i) => <WishlistCard key={i.id} item={i} userId={user.id} />)}</ul>
      )}
    </div>
  );
}
