import Link from "next/link";
import { ButtonLink, Logo } from "./ui";

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-plum-100/60 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          {signedIn ? (
            <ButtonLink href="/dashboard" variant="secondary">Dashboard</ButtonLink>
          ) : (
            <>
              <Link href="/auth" className="hidden rounded-full px-4 py-2 text-sm font-semibold text-plum hover:bg-plum-100 sm:inline-flex">Log in</Link>
              <ButtonLink href="/auth?mode=signup">Create my page</ButtonLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-plum-100/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>© {new Date().getFullYear()} LittleSomething · Give a little. Make someone&apos;s day.</p>
        <nav className="flex gap-4">
          <Link href="/terms" className="hover:text-plum">Terms</Link>
          <Link href="/privacy" className="hover:text-plum">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
