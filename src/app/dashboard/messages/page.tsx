import { getDashboardContext } from "../data";
import { HideToggle } from "./client";
import { Badge, EmptyState } from "@/components/ui";

export default async function MessagesPage() {
  const { supabase } = await getDashboardContext();
  const { data, error } = await supabase
    .from("messages")
    .select("id, author_name, is_anonymous, body, visibility, is_hidden, moderation_status, gift_id, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error("Could not load messages");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-plum">Messages</h1>
        <p className="mt-1 text-sm text-ink-muted">Private notes are only ever visible to you. You can hide any public note from your wall.</p>
      </div>
      {!data || data.length === 0 ? (
        <EmptyState emoji="💌" title="No messages yet">When friends leave notes, you&apos;ll find them here.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.map((m) => (
            <li key={m.id} className={`card space-y-3 py-4 ${m.is_hidden ? "opacity-70" : ""}`}>
              <p className="whitespace-pre-line">{m.body}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className="font-semibold text-plum">— {m.is_anonymous || !m.author_name ? "Anonymous" : m.author_name}</span>
                  <span>{new Date(m.created_at).toLocaleDateString("en-NG", { dateStyle: "medium" })}</span>
                  {m.visibility === "private" ? <Badge>Private</Badge> : <Badge tone="good">Public</Badge>}
                  {m.gift_id && <Badge tone="warn">With a gift</Badge>}
                  {m.is_hidden && <Badge tone="bad">Hidden</Badge>}
                  {m.moderation_status === "hidden_by_admin" && <Badge tone="bad">Removed by moderators</Badge>}
                </div>
                {m.visibility === "public" && m.moderation_status === "visible" && <HideToggle id={m.id} hidden={m.is_hidden} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
