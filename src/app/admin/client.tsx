"use client";

import { useActionState, useState, useTransition } from "react";
import {
  recheckPayment, saveLegalPage, setPayoutStatus, setCelebrationSuspended, setFeatureFlag, setMessageModeration,
  setProfileSuspended, setReportStatus, type AdminResult,
} from "./actions";
import { Button, Field } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

function useAct() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<AdminResult>({});
  const run = (fn: () => Promise<AdminResult>) => start(async () => setMsg(await fn()));
  const note = msg.message ? <span role="status" className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.message}</span> : null;
  return { pending, run, note };
}

const small = "min-h-9 px-3 py-1 text-xs";

export function SuspendButtons({ kind, id, suspended }: { kind: "celebration" | "profile"; id: string; suspended: boolean }) {
  const { pending, run, note } = useAct();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={suspended ? "ghost" : "danger"} className={small} disabled={pending} onClick={() => {
        const why = suspended ? undefined : prompt("Reason (shown to the creator):") ?? undefined;
        if (!suspended && why === undefined) return;
        run(() => (kind === "celebration" ? setCelebrationSuspended : setProfileSuspended)(id, !suspended, why));
      }}>
        {suspended ? `Restore ${kind === "profile" ? "user" : "page"}` : `Suspend ${kind === "profile" ? "user" : "page"}`}
      </Button>
      {note}
    </div>
  );
}

export function MessageModeration({ id, hidden }: { id: string; hidden: boolean }) {
  const { pending, run, note } = useAct();
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant={hidden ? "ghost" : "danger"} className={small} disabled={pending} onClick={() => run(() => setMessageModeration(id, !hidden))}>
        {hidden ? "Restore" : "Remove"}
      </Button>{note}
    </span>
  );
}

export function ReportActions({ id }: { id: string }) {
  const { pending, run, note } = useAct();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" className={small} disabled={pending} onClick={() => run(() => setReportStatus(id, "reviewing"))}>Reviewing</Button>
      <Button className={small} disabled={pending} onClick={() => run(() => setReportStatus(id, "resolved"))}>Resolved</Button>
      <Button variant="ghost" className={small} disabled={pending} onClick={() => run(() => setReportStatus(id, "dismissed"))}>Dismiss</Button>
      {note}
    </div>
  );
}

export function FlagToggle({ flag, enabled }: { flag: string; enabled: boolean }) {
  const { pending, run, note } = useAct();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant={enabled ? "danger" : "primary"} className={small} disabled={pending}
        onClick={() => { if (confirm(`${enabled ? "Disable" : "Enable"} ${flag}?`)) run(() => setFeatureFlag(flag, !enabled)); }}>
        {enabled ? "Turn off" : "Turn on"}
      </Button>
      {note}
    </div>
  );
}

export function RecheckButton({ reference }: { reference: string }) {
  const { pending, run, note } = useAct();
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="ghost" className={small} disabled={pending} onClick={() => run(() => recheckPayment(reference))}>Re-verify</Button>{note}
    </span>
  );
}

export function PayoutToggle({ ownerId, paused }: { ownerId: string; paused: boolean }) {
  const { pending, run, note } = useAct();
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant={paused ? "ghost" : "danger"} className={small} disabled={pending}
        onClick={() => { if (confirm(paused ? "Restore payouts for this creator?" : "Pause payouts for this creator?")) run(() => setPayoutStatus(ownerId, paused ? "verified" : "rejected")); }}>
        {paused ? "Restore payouts" : "Pause payouts"}
      </Button>{note}
    </span>
  );
}

export function LegalForm({ slug, title, body }: { slug: string; title: string; body: string }) {
  const [state, action] = useActionState<AdminResult, FormData>(saveLegalPage, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <Field label="Title" name={`lt-${slug}`}><input id={`lt-${slug}`} name="title" className="input" defaultValue={title} /></Field>
      <Field label="Content" name={`lb-${slug}`}><textarea id={`lb-${slug}`} name="body" className="input min-h-64 font-mono text-sm" defaultValue={body} /></Field>
      {state.message && <p role="status" className={`text-sm ${state.ok ? "text-emerald-700" : "text-red-700"}`}>{state.message}</p>}
      <SubmitButton>Save {slug}</SubmitButton>
    </form>
  );
}
