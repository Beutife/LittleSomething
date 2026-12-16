import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";

export interface PublicCelebrationContext {
  profileId: string;
  username: string;
  displayName: string;
  celebrationId: string;
}

/** Looks up a published, non-suspended page by username (server-side, service role). */
export async function findPublicCelebration(username: string): Promise<PublicCelebrationContext | null> {
  const db = createServiceClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, username, display_name, is_suspended")
    .eq("username", username)
    .maybeSingle();
  if (!profile || profile.is_suspended) return null;
  const { data: celebration } = await db
    .from("celebrations")
    .select("id, is_published, is_suspended")
    .eq("owner_id", profile.id)
    .maybeSingle();
  if (!celebration || !celebration.is_published || celebration.is_suspended) return null;
  return {
    profileId: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    celebrationId: celebration.id,
  };
}
