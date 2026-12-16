import type { ActionState } from "@/app/dashboard/actions";
import { Alert } from "./ui";

export function FormMessage({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>;
}
