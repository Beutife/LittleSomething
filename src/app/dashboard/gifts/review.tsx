"use client";
import { useState, useTransition } from "react";
import { reviewExternalGift } from "../actions";
import { Button } from "@/components/ui";

export function ReviewButtons({ giftId }: { giftId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const act = (received: boolean) => start(async () => { const r = await reviewExternalGift(giftId, received); if (!r.ok) setErr(r.message ?? "Failed"); });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button className="min-h-9 px-3 py-1 text-xs" disabled={pending} onClick={() => act(true)}>I received it</Button>
      <Button variant="ghost" className="min-h-9 px-3 py-1 text-xs" disabled={pending} onClick={() => act(false)}>Not received</Button>
      {err && <span role="alert" className="text-xs text-red-700">{err}</span>}
    </div>
  );
}
