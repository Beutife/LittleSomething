"use client";
import { Alert, Button } from "@/components/ui";
export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="space-y-4">
      <Alert tone="error">We couldn&apos;t load this section. Check your connection and try again.</Alert>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
