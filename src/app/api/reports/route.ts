import { reportRequestSchema, firstError, looksAutomated } from "@/lib/validation";
import { fail, isSameOrigin, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { findPublicCelebration } from "@/lib/public/celebration";
import { createServiceClient } from "@/lib/supabase/admin";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail("Forbidden", 403);
  if (!(await rateLimit("report", 5, 3600))) return fail("Too many reports. Please try later.", 429);
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return fail("Invalid request", 400);
  }
  const parsed = reportRequestSchema.safeParse(body);
  if (!parsed.success) return fail(firstError(parsed.error), 422);
  const r = parsed.data;
  if (r.website || looksAutomated(r.started_at)) return fail("Please try again", 400);

  const page = await findPublicCelebration(r.username);
  if (!page) return fail("Page not found", 404);
  const db = createServiceClient();

  if (r.message_id) {
    const { data: msg } = await db
      .from("messages")
      .select("id")
      .eq("id", r.message_id)
      .eq("celebration_id", page.celebrationId)
      .maybeSingle();
    if (!msg) return fail("Message not found", 404);
  }
  const { user } = await getUser();
  const { error } = await db.from("reports").insert({
    celebration_id: page.celebrationId,
    message_id: r.message_id ?? null,
    reporter_user_id: user?.id ?? null,
    reason: r.reason,
    details: r.details ?? null,
  });
  if (error) return fail("Could not submit report", 500);
  return json({ ok: true });
}
