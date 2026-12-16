import { ButtonLink, Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main id="main" className="confetti-bg mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <Logo />
      <p aria-hidden className="text-5xl">🎈</p>
      <h1 className="text-2xl font-extrabold text-plum">We couldn&apos;t find that page</h1>
      <p className="text-ink-muted">The link may be wrong, or the page may not be published yet.</p>
      <ButtonLink href="/">Go home</ButtonLink>
    </main>
  );
}
