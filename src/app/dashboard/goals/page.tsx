import { getDashboardContext } from "../data";
import { GoalCard, GoalForm, type GoalRow } from "./client";
import { Alert, EmptyState } from "@/components/ui";

export default async function GoalsPage() {
  const { supabase, celebration } = await getDashboardContext();
  if (!celebration) return <Alert tone="info">Set up your celebration first on the “Page &amp; profile” tab.</Alert>;
  const { data, error } = await supabase
    .from("gift_goals")
    .select("id, title, description, target_amount_kobo, deadline, raised_kobo, contributor_count, is_active")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load goals");
  const goals = (data ?? []) as GoalRow[];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-plum">Group goals</h1>
        <p className="mt-1 text-sm text-ink-muted">Bigger dreams, shared. Progress counts confirmed contributions only.</p>
      </div>
      <details className="card" open={goals.length === 0}>
        <summary className="cursor-pointer text-lg font-bold text-plum">+ New goal</summary>
        <div className="mt-4"><GoalForm /></div>
      </details>
      {goals.length === 0 ? (
        <EmptyState emoji="🎯" title="No goals yet">Try “Support my graduation celebration — ₦100,000”.</EmptyState>
      ) : (
        <ul className="space-y-4">{goals.map((g) => <GoalCard key={g.id} goal={g} />)}</ul>
      )}
    </div>
  );
}
