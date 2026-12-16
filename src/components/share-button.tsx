"use client";
import { useEffect, useState } from "react";
import { Button } from "./ui";

/** Makes "/u/beulah" absolute using NEXT_PUBLIC_SITE_URL, or the current site if that isn't set. */
function useAbsoluteUrl(pathOrUrl: string) {
  const [url, setUrl] = useState(pathOrUrl);
  useEffect(() => {
    if (!/^https?:\/\//.test(pathOrUrl)) setUrl(`${window.location.origin}${pathOrUrl}`);
  }, [pathOrUrl]);
  return url;
}

export function ShareLinkCard({ path, title, published }: { path: string; title: string; published: boolean }) {
  const url = useAbsoluteUrl(path);
  const [copied, setCopied] = useState(false);
  const message = `${title} 🎉 Celebrate with me on LittleSomething: ${url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const el = document.getElementById("share-url") as HTMLInputElement | null;
      el?.select();
      document.execCommand?.("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title, text: "Celebrate with me on LittleSomething 🎉", url }); } catch { /* cancelled */ }
    } else {
      void copy();
    }
  }

  return (
    <section aria-labelledby="share-heading" className="card space-y-3">
      <h2 id="share-heading" className="text-lg font-bold text-plum">Your page link</h2>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="share-url" className="sr-only">Your page link</label>
        <input id="share-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="input font-semibold text-plum" />
        <Button type="button" onClick={copy} className="shrink-0">{copied ? "Copied!" : "Copy link"}</Button>
      </div>
      <span aria-live="polite" className="sr-only">{copied ? "Link copied to clipboard" : ""}</span>
      {published ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={share}>Share…</Button>
          <a className="inline-flex min-h-11 items-center rounded-full bg-[#075E54] px-5 text-sm font-semibold text-white"
            href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          <a className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-white"
            href={`https://x.com/intent/post?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Post on X</a>
          <a className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold text-plum ring-1 ring-plum-100 hover:bg-plum-100"
            href={path} target="_blank" rel="noopener noreferrer">Open my page ↗</a>
        </div>
      ) : (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This link will work once you publish your page. <a href="/dashboard/profile" className="font-semibold underline">Publish it here</a>.
        </p>
      )}
      <p className="text-xs text-ink-muted">Tip: put it in your WhatsApp status, Instagram bio or X profile.</p>
    </section>
  );
}

/** Kept for compatibility with older imports. */
export function ShareButton({ url, title }: { url: string; title: string }) {
  return <ShareLinkCard path={url} title={title} published />;
}
