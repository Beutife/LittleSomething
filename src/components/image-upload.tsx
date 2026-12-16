"use client";
import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { validateUpload } from "@/lib/validation";

/** Uploads to public-media/<userId>/... and puts the public URL in a hidden input. */
export function ImageUpload({ name, userId, initialUrl, label }: { name: string; userId: string; initialUrl?: string | null; label: string }) {
  const [url, setUrl] = useState(initialUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const problem = validateUpload(file);
    if (problem) { setError(problem); e.target.value = ""; return; }
    setBusy(true);
    setError(null);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const supabase = createSupabaseBrowserClient();
    const { error: upErr } = await supabase.storage.from("public-media").upload(path, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (upErr) { setError("Upload failed. Please try a smaller image."); return; }
    setUrl(supabase.storage.from("public-media").getPublicUrl(path).data.publicUrl);
  }

  return (
    <div className="space-y-2">
      <span className="block text-sm font-semibold text-plum">{label}</span>
      <div className="flex items-center gap-4">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="h-16 w-16 rounded-xl object-cover ring-1 ring-plum-100" />
        ) : (
          <div aria-hidden className="flex h-16 w-16 items-center justify-center rounded-xl bg-cream-200 text-2xl">📷</div>
        )}
        <div className="space-y-1">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-semibold text-plum ring-1 ring-plum-100 hover:bg-plum-100">
            {busy ? "Uploading…" : url ? "Change image" : "Upload image"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={busy} />
          </label>
          {url && <button type="button" className="ml-2 text-sm text-ink-muted underline" onClick={() => setUrl("")}>Remove</button>}
          <p className="text-xs text-ink-muted">JPG, PNG or WebP, up to 2 MB</p>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <input type="hidden" name={name} value={url} />
    </div>
  );
}
