"use client";

import { useActionState, useState, useTransition } from "react";
import { deleteGoal, saveGoal, setGoalActive, type ActionState } from "../actions";
import { Badge, Button, Field, Progress } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-status";
import { formatNaira, progressPercent } from "@/lib/money";

export interface GoalRow {
  id: string; title: string; description: string | null; target_amount_kobo: number; deadline: string | null;
  raised_kobo: number; contributor_count: number; is_active: boolean;
}

export function GoalForm({ goal, onDone }: { goal?: GoalRow; onDone?: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await saveGoal(prev, fd);
    if (r.ok) onDone?.();
    return r;
  }, {});
  const e = state.errors ?? {};
  const k = goal?.id ?? "new";
  return (
    <form action={action} className="space-y-4" noValidate>
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <Field label="Goal title" name={`title-${k}`} error={e.title} hint="e.g. Help me get a laptop">
        <input id={`title-${k}`} name="title" className="input" defaultValue={goal?.title} maxLength={100} required />
      </Field>
      <Field label="Why it matters (optional)" name={`desc-${k}`} error={e.description}>
        <textarea id={`desc-${k}`} name="description" className="input min-h-20" maxLength={500} defaultValue={goal?.description ?? ""} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Target (₦)" name={`target-${k}`} error={e.target_amount}>
          <input id={`target-${k}`} name="target_amount" inputMode="decimal" className="input" required
            defaultValue={goal ? String(goal.target_amount_kobo / 100) : ""} placeholder="e.g. 500000" />
        </Field>
        <Field label="Deadline (optional)" name={`deadline-${k}`} error={e.deadline}>
          <input id={`deadline-${k}`} name="deadline" type="date" className="input" defaultValue={goal?.deadline ?? ""} />
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton>{goal ? "Save changes" : "Create goal"}</SubmitButton>
    </form>
  );
}

export function GoalCard({ goal }: { goal: GoalRow }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const pct = progressPercent(goal.raised_kobo, goal.target_amount_kobo);
  return (
    <li className="card space-y-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-bold text-plum">{goal.title}</h3>
        <div className="flex gap-2">{pct >= 100 && <Badge tone="good">Reached 🎉</Badge>}{!goal.is_active && <Badge>Hidden</Badge>}</div>
      </div>
      <Progress percent={pct} label={goal.title} />
      <p className="text-sm text-ink-muted">{formatNaira(goal.raised_kobo)} raised of {formatNaira(goal.target_amount_kobo)} · {goal.contributor_count} contributors</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Edit"}</Button>
        <Button variant="ghost" disabled={pending} onClick={() => start(() => setGoalActive(goal.id, !goal.is_active))}>{goal.is_active ? "Hide" : "Show"}</Button>
        <Button variant="danger" disabled={pending} onClick={() => {
          if (!confirm(`Delete “${goal.title}”?`)) return;
          start(async () => { const r = await deleteGoal(goal.id); if (r.message) setMsg(r.message); });
        }}>Delete</Button>
      </div>
      {msg && <p role="alert" className="text-sm text-red-700">{msg}</p>}
      {editing && <div className="border-t border-plum-100 pt-4"><GoalForm goal={goal} onDone={() => setEditing(false)} /></div>}
    </li>
  );
}
