import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthForm } from "./auth-form";
import { Logo } from "@/components/ui";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log in or sign up" };

export default async function AuthPage() {
  const { user } = await getUser();
  if (user) redirect("/dashboard");
  return (
    <main id="main" className="confetti-bg flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center"><Logo className="text-xl" /></div>
        <Suspense>
          <AuthForm />
        </Suspense>
      </div>
    </main>
  );
}
