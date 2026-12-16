import { getDashboardContext } from "../../data";
import { CelebrationHero } from "@/app/u/[username]/hero";
import { CelebrationInteractive, type PublicGoal, type PublicWishlistItem } from "@/app/u/[username]/interactive";
import { Alert, ButtonLink } from "@/components/ui";

export default async function PreviewPage() {
  const { supabase, profile, celebration } = await getDashboardContext();
  if (!profile || !celebration || !profile.username) {
    return <Alert tone="info">Add a username and celebration details to preview your page.</Alert>;
  }
  const [{ data: wishlist }, { data: goals }] = await Promise.all([
    supabase.from("wishlist_items").select("id, name, description, image_url, target_amount_kobo, external_url, priority, raised_kobo, contributor_count").eq("is_active", true),
    supabase.from("gift_goals").select("id, title, description, target_amount_kobo, deadline, raised_kobo, contributor_count").eq("is_active", true),
  ]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Alert tone="warn">Preview — this is how visitors will see your page. Gifts are disabled here.</Alert>
        <ButtonLink href="/dashboard/profile" variant="ghost">Back to editing</ButtonLink>
      </div>
      <div className="overflow-hidden rounded-xl2 ring-1 ring-plum-100">
        <CelebrationHero profile={profile} celebration={celebration} />
        <CelebrationInteractive username={profile.username} displayName={profile.display_name} paymentMode={null} platformPercent={10}
          wishlist={(wishlist ?? []) as PublicWishlistItem[]} goals={(goals ?? []) as PublicGoal[]} initialWall={[]} />
      </div>
    </div>
  );
}
