"use client";

import { useActionState, useTransition, useState } from "react";
import { deleteWishlistItem, saveWishlistItem, setWishlistActive, type ActionState } from "../actions";
import { Badge, Button, Field, Progress } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-status";
import { ImageUpload } from "@/components/image-upload";
import { formatNaira, progressPercent } from "@/lib/money";

export interface WishlistRow {
  id: string; name: string; description: string | null; image_url: string | null; target_amount_kobo: number;
  external_url: string | null; priority: number | null; raised_kobo: number; contributor_count: number; is_active: boolean;
}

export function WishlistForm({ userId, item, onDone }: { userId: string; item?: WishlistRow; onDone?: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await saveWishlistItem(prev, fd);
    if (r.ok) onDone?.();
    return r;
  }, {});
  const e = state.errors ?? {};
  const k = item?.id ?? "new";
  return (
    <form action={action} className="space-y-4" noValidate>
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Item name" name={`name-${k}`} error={e.name}>
          <input id={`name-${k}`} name="name" className="input" defaultValue={item?.name} maxLength={100} required />
        </Field>
        <Field label="Target amount (₦)" name={`target-${k}`} error={e.target_amount}>
          <input id={`target-${k}`} name="target_amount" inputMode="decimal" className="input" required
            defaultValue={item ? String(item.target_amount_kobo / 100) : ""} placeholder="e.g. 45000" />
        </Field>
      </div>
      <Field label="Description" name={`desc-${k}`} error={e.description}>
        <textarea id={`desc-${k}`} name="description" className="input min-h-20" maxLength={500} defaultValue={item?.description ?? ""} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Store link (optional)" name={`url-${k}`} error={e.external_url} hint="Opens the seller's website">
          <input id={`url-${k}`} name="external_url" className="input" defaultValue={item?.external_url ?? ""} placeholder="https://…" />
        </Field>
        <Field label="Priority" name={`prio-${k}`} error={e.priority}>
          <select id={`prio-${k}`} name="priority" className="input" defaultValue={item?.priority ? String(item.priority) : ""}>
            <option value="">Normal</option><option value="1">Top wish</option><option value="2">Nice to have</option><option value="3">Low</option>
          </select>
        </Field>
      </div>
      <ImageUpload name="image_url" userId={userId} initialUrl={item?.image_url} label="Image (optional)" />
      {e.image_url && <p role="alert" className="text-sm text-red-700">{e.image_url}</p>}
      <FormMessage state={state} />
      <SubmitButton>{item ? "Save changes" : "Add to wishlist"}</SubmitButton>
    </form>
  );
}

export function WishlistCard({ item, userId }: { item: WishlistRow; userId: string }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <li className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-3">
          {item.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt="" className="h-14 w-14 rounded-xl object-cover" />
          )}
          <div>
            <h3 className="font-bold text-plum">{item.name}</h3>
            <p className="text-sm text-ink-muted">{formatNaira(item.raised_kobo)} of {formatNaira(item.target_amount_kobo)} · {item.contributor_count} contributions</p>
          </div>
        </div>
        {!item.is_active && <Badge>Hidden</Badge>}
      </div>
      <Progress percent={progressPercent(item.raised_kobo, item.target_amount_kobo)} label={item.name} />
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Edit"}</Button>
        <Button variant="ghost" disabled={pending} onClick={() => start(() => setWishlistActive(item.id, !item.is_active))}>
          {item.is_active ? "Hide" : "Show"}
        </Button>
        <Button variant="danger" disabled={pending} onClick={() => {
          if (!confirm(`Delete “${item.name}”?`)) return;
          start(async () => { const r = await deleteWishlistItem(item.id); if (r.message) setMsg(r.message); });
        }}>Delete</Button>
      </div>
      {msg && <p role="alert" className="text-sm text-red-700">{msg}</p>}
      {editing && <div className="border-t border-plum-100 pt-4"><WishlistForm userId={userId} item={item} onDone={() => setEditing(false)} /></div>}
    </li>
  );
}
