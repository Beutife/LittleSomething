import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export async function LegalPage({ slug }: { slug: "terms" | "privacy" }) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("legal_pages").select("title, body, updated_at").eq("slug", slug).maybeSingle();
  if (!data) notFound();
  return (
    <>
      <SiteHeader signedIn={false} />
      <main id="main" className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <article className="card space-y-4">
          <h1 className="text-3xl font-extrabold text-plum">{data.title}</h1>
          <p className="text-xs text-ink-muted">Last updated {new Date(data.updated_at).toLocaleDateString("en-NG", { dateStyle: "long" })}</p>
          <div className="whitespace-pre-line leading-relaxed text-ink">{data.body}</div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
