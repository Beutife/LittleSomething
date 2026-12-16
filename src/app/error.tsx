"use client";
import { Button } from "@/components/ui";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p aria-hidden className="text-5xl">😕</p>
      <h1 className="text-2xl font-extrabold text-plum">Something went wrong</h1>
      <p className="text-ink-muted">Please try again. If it keeps happening, refresh the page.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
