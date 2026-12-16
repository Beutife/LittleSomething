import { Logo, Alert } from "@/components/ui";
import { DashboardNav } from "./nav";
import { getDashboardContext } from "./data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await getDashboardContext();
  return (
    <div className="min-h-screen">
      <header className="border-b border-plum-100/60 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-ink-muted sm:inline">Hi, {profile?.display_name?.split(" ")[0]}</span>
            <form action="/auth/signout" method="post">
              <button className="rounded-full px-3 py-2 text-sm font-semibold text-plum hover:bg-plum-100">Log out</button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 md:grid-cols-[200px_1fr]">
        <aside><DashboardNav isAdmin={isAdmin} /></aside>
        <main id="main" className="min-w-0 space-y-6">
          {profile?.is_suspended && (
            <Alert tone="error">Your account has been suspended{profile.suspension_reason ? `: ${profile.suspension_reason}` : ""}. Your page is hidden from the public. Contact support if you think this is a mistake.</Alert>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
