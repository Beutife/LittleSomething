import { Logo } from "@/components/ui";
import { THEME_STYLES } from "@/lib/themes";
import { CELEBRATION_LABELS } from "@/lib/validation";

export interface HeroProfile { display_name: string; avatar_url: string | null; bio: string | null; social_links: unknown }
export interface HeroCelebration { type: string; title: string; description: string | null; celebration_date: string | null; theme: string }

export function CelebrationHero({ profile, celebration }: { profile: HeroProfile; celebration: HeroCelebration }) {
  const theme = THEME_STYLES[celebration.theme] ?? THEME_STYLES.sunrise!;
  const social = (profile.social_links ?? {}) as Record<string, string>;
  const dateLabel = celebration.celebration_date
    ? new Date(`${celebration.celebration_date}T12:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })
    : null;
  return (
    <section className={`confetti-bg bg-gradient-to-b ${theme.hero}`}>
      <div className="mx-auto max-w-3xl px-4 pb-10 pt-6 sm:px-6">
        <Logo className="text-sm opacity-80" />
        <div className="mt-8 flex flex-col items-center text-center">
          {profile.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatar_url} alt="" className="h-28 w-28 rounded-full object-cover ring-4 ring-white shadow-soft" />
          ) : (
            <div aria-hidden className="flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-coral to-apricot text-4xl font-bold text-white ring-4 ring-white">
              {profile.display_name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <p className="mt-4 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-plum">
            {CELEBRATION_LABELS[celebration.type as keyof typeof CELEBRATION_LABELS]}{dateLabel ? ` · ${dateLabel}` : ""}
          </p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-plum sm:text-4xl">{celebration.title}</h1>
          <p className="mt-1 font-semibold text-ink-muted">{profile.display_name}</p>
          {celebration.description && <p className="mt-4 max-w-xl whitespace-pre-line text-ink">{celebration.description}</p>}
          {profile.bio && <p className="mt-3 max-w-xl text-sm text-ink-muted">{profile.bio}</p>}
          <p className="mt-5 max-w-md text-base font-medium text-plum">
            Come celebrate with me! A little something — a gift, a contribution or just a kind note — would make my day. 💛
          </p>
          {Object.keys(social).length > 0 && (
            <ul className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
              {social.instagram && <li><a className="rounded-full bg-white px-3 py-1 font-semibold text-plum" href={`https://instagram.com/${encodeURIComponent(social.instagram)}`} target="_blank" rel="noopener noreferrer">Instagram</a></li>}
              {social.x && <li><a className="rounded-full bg-white px-3 py-1 font-semibold text-plum" href={`https://x.com/${encodeURIComponent(social.x)}`} target="_blank" rel="noopener noreferrer">X</a></li>}
              {social.tiktok && <li><a className="rounded-full bg-white px-3 py-1 font-semibold text-plum" href={`https://tiktok.com/@${encodeURIComponent(social.tiktok)}`} target="_blank" rel="noopener noreferrer">TikTok</a></li>}
              {social.linkedin?.startsWith("https://") && <li><a className="rounded-full bg-white px-3 py-1 font-semibold text-plum" href={social.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a></li>}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
