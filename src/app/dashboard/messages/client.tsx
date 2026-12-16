"use client";
import { useTransition } from "react";
import { setMessageHidden } from "../actions";
import { Button } from "@/components/ui";

export function HideToggle({ id, hidden }: { id: string; hidden: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" className="min-h-9 px-3 py-1 text-xs" disabled={pending} onClick={() => start(() => setMessageHidden(id, !hidden))}>
      {pending ? "…" : hidden ? "Show on wall" : "Hide from wall"}
    </Button>
  );
}
