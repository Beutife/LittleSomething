"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import {
  celebrationSchema,
  fieldErrors,
  goalSchema,
  paystackLinkSchema,
  profileSchema,
  wishlistItemSchema,
} from "@/lib/validation";

export type ActionState = { ok?: boolean; message?: string; errors?: Record<string, string> };

const fd = (form: FormData) => Object.fromEntries(form.entries());
const mediaPrefix = (userId: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-media/${userId}/`;

/** Image URLs must point at the user's own folder in our storage bucket. */
function ownImageOrNull(url: string | undefined, userId: string): string | null | false {
  if (!url) return null;
  return url.startsWith(mediaPrefix(userId)) ? url : false;
}

export async function saveProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const parsed = profileSchema.safeParse(fd(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const p = parsed.data;
  const avatar = ownImageOrNull(p.avatar_url, user.id);
  if (avatar === false) return { errors: { avatar_url: "Please upload your photo again" } };

  const social: Record<string, string> = {};
  if (p.instagram) social.instagram = p.instagram.replace(/^@/, "");
  if (p.x) social.x = p.x.replace(/^@/, "");
  if (p.tiktok) social.tiktok = p.tiktok.replace(/^@/, "");
  if (p.linkedin) social.linkedin = p.linkedin;

  const { error } = await supabase
    .from("profiles")
    .update({ username: p.username, display_name: p.display_name, bio: p.bio ?? null, avatar_url: avatar, social_links: social })
    .eq("id", user.id);
  if (error) {
    if (error.code === "23505") return { errors: { username: "That username is taken" } };
    return { message: "Could not save your profile. Please try again." };
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/u/${p.username}`);
  return { ok: true, message: "Profile saved" };
}

export async function saveCelebration(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const parsed = celebrationSchema.safeParse(fd(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const c = { ...parsed.data, description: parsed.data.description ?? null, celebration_date: parsed.data.celebration_date ?? null };

  const { data: existing } = await supabase.from("celebrations").select("id").eq("owner_id", user.id).maybeSingle();
  const { error } = existing
    ? await supabase.from("celebrations").update(c).eq("id", existing.id)
    : await supabase.from("celebrations").insert({ ...c, owner_id: user.id, is_published: false });
  if (error) return { message: "Could not save your celebration. Please try again." };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Celebration saved" };
}

export async function setPublished(publish: boolean): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).single();
  if (publish && !profile?.username) return { message: "Choose a username before publishing" };
  const { error } = await supabase.from("celebrations").update({ is_published: publish }).eq("owner_id", user.id);
  if (error) return { message: "Could not update your page" };
  revalidatePath("/dashboard", "layout");
  if (profile?.username) revalidatePath(`/u/${profile.username}`);
  return { ok: true, message: publish ? "Your page is live!" : "Your page is now hidden" };
}

async function myCelebrationId() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("celebrations").select("id").eq("owner_id", user.id).maybeSingle();
  return { supabase, user, celebrationId: data?.id as string | undefined };
}

export async function saveWishlistItem(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user, celebrationId } = await myCelebrationId();
  if (!celebrationId) return { message: "Set up your celebration first" };
  const parsed = wishlistItemSchema.safeParse(fd(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const w = parsed.data;
  const image = ownImageOrNull(w.image_url, user.id);
  if (image === false) return { errors: { image_url: "Please upload the image again" } };
  const row = {
    name: w.name,
    description: w.description ?? null,
    image_url: image,
    target_amount_kobo: w.target_amount,
    external_url: w.external_url ?? null,
    priority: w.priority ?? null,
  };
  const id = z.string().uuid().safeParse(form.get("id"));
  const { error } = id.success
    ? await supabase.from("wishlist_items").update(row).eq("id", id.data).eq("owner_id", user.id)
    : await supabase.from("wishlist_items").insert({ ...row, owner_id: user.id, celebration_id: celebrationId });
  if (error) return { message: "Could not save this item" };
  revalidatePath("/dashboard/wishlist");
  return { ok: true, message: "Wishlist updated" };
}

export async function setWishlistActive(id: string, active: boolean) {
  const { supabase, user } = await requireUser();
  if (!z.string().uuid().safeParse(id).success) return;
  await supabase.from("wishlist_items").update({ is_active: active }).eq("id", id).eq("owner_id", user.id);
  revalidatePath("/dashboard/wishlist");
}

export async function deleteWishlistItem(id: string): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (!z.string().uuid().safeParse(id).success) return { message: "Invalid item" };
  const { data } = await supabase.from("wishlist_items").select("raised_kobo").eq("id", id).eq("owner_id", user.id).single();
  if (data && Number(data.raised_kobo) > 0) return { message: "Items with contributions can be hidden, not deleted" };
  await supabase.from("wishlist_items").delete().eq("id", id).eq("owner_id", user.id);
  revalidatePath("/dashboard/wishlist");
  return { ok: true };
}

export async function saveGoal(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user, celebrationId } = await myCelebrationId();
  if (!celebrationId) return { message: "Set up your celebration first" };
  const parsed = goalSchema.safeParse(fd(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const g = parsed.data;
  const row = { title: g.title, description: g.description ?? null, target_amount_kobo: g.target_amount, deadline: g.deadline ?? null };
  const id = z.string().uuid().safeParse(form.get("id"));
  const { error } = id.success
    ? await supabase.from("gift_goals").update(row).eq("id", id.data).eq("owner_id", user.id)
    : await supabase.from("gift_goals").insert({ ...row, owner_id: user.id, celebration_id: celebrationId });
  if (error) return { message: "Could not save this goal" };
  revalidatePath("/dashboard/goals");
  return { ok: true, message: "Goal saved" };
}

export async function setGoalActive(id: string, active: boolean) {
  const { supabase, user } = await requireUser();
  if (!z.string().uuid().safeParse(id).success) return;
  await supabase.from("gift_goals").update({ is_active: active }).eq("id", id).eq("owner_id", user.id);
  revalidatePath("/dashboard/goals");
}

export async function deleteGoal(id: string): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (!z.string().uuid().safeParse(id).success) return { message: "Invalid goal" };
  const { data } = await supabase.from("gift_goals").select("raised_kobo").eq("id", id).eq("owner_id", user.id).single();
  if (data && Number(data.raised_kobo) > 0) return { message: "Goals with contributions can be hidden, not deleted" };
  await supabase.from("gift_goals").delete().eq("id", id).eq("owner_id", user.id);
  revalidatePath("/dashboard/goals");
  return { ok: true };
}

export async function setMessageHidden(id: string, hidden: boolean) {
  const { supabase, user } = await requireUser();
  if (!z.string().uuid().safeParse(id).success) return;
  await supabase.from("messages").update({ is_hidden: hidden }).eq("id", id).eq("recipient_id", user.id);
  revalidatePath("/dashboard/messages");
}

export async function savePaymentLink(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const raw = String(form.get("paystack_payment_link") ?? "").trim();
  let link: string | null = null;
  if (raw) {
    const parsed = paystackLinkSchema.safeParse(raw);
    if (!parsed.success) return { errors: { paystack_payment_link: parsed.error.issues[0]!.message } };
    link = parsed.data;
  }
  const { error } = await supabase
    .from("creator_payment_methods")
    .update({ paystack_payment_link: link })
    .eq("owner_id", user.id);
  if (error) return { message: "Could not save your payment link" };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: link ? "Payment link saved" : "Payment link removed" };
}

export async function reviewExternalGift(giftId: string, received: boolean): Promise<ActionState> {
  const { supabase } = await requireUser();
  if (!z.string().uuid().safeParse(giftId).success) return { message: "Invalid gift" };
  // Ownership and allowed statuses are enforced inside the SQL function.
  const { error } = await supabase.rpc("creator_review_external_gift", { p_gift_id: giftId, p_received: received });
  if (error) return { message: "Could not update this gift" };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

