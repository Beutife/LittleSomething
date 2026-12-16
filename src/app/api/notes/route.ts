import { noteRequestSchema, firstError, looksAutomated } from "@/lib/validation";
import { fail, isSameOrigin, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { findPublicCelebration } from "@/lib/public/celebration";
import { createServiceClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail("Forbidden", 403);
  if (!(await rateLimit("note", 5, 600))) return fail("You're sending notes too quickly. Please wait a little.", 429);
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return fail("Invalid request", 400);
  }
  const parsed = noteRequestSchema.safeParse(body);
  if (!parsed.success) return fail(firstError(parsed.error), 422);
  const n = parsed.data;
  if (n.website || looksAutomated(n.started_at)) return fail("Please try again", 400);

  const page = await findPublicCelebration(n.username);
  if (!page) return fail("This page is not available", 404);

  const { data, error } = await createServiceClient()
    .from("messages")
    .insert({
      celebration_id: page.celebrationId,
      recipient_id: page.profileId,
      author_name: n.is_anonymous ? null : n.author_name ?? null,
      is_anonymous: n.is_anonymous,
      body: n.body,
      visibility: n.visibility,
    })
    .select("id, author_name, is_anonymous, body, visibility, created_at")
    .single();
  if (error) return fail("We couldn't send your note. Please try again.", 500);
  return json({ ok: true, message: data });
}
