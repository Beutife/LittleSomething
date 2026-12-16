/**
 * Minimal chainable fake of the supabase-js query builder for route tests.
 * Responses are chosen by `${table}:${op}` and recorded calls can be inspected.
 */
export type Op = "select" | "insert" | "update" | "delete";
export interface Call { table: string; op: Op; payload?: unknown; filters: Array<[string, string, unknown]> }
type Responder = (call: Call) => { data?: unknown; error?: unknown };

export function createFakeDb(responders: Record<string, Responder | { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const rpcCalls: Array<{ fn: string; args: unknown }> = [];

  function builder(table: string) {
    const call: Call = { table, op: "select", filters: [] };
    let recorded = false;
    const resolve = () => {
      if (!recorded) { calls.push(call); recorded = true; }
      const r = responders[`${table}:${call.op}`];
      const out = typeof r === "function" ? r(call) : r ?? { data: null, error: null };
      return { data: out.data ?? null, error: out.error ?? null };
    };
    const b: Record<string, unknown> = {
      select: () => b,
      insert: (payload: unknown) => { call.op = "insert"; call.payload = payload; return b; },
      update: (payload: unknown) => { call.op = "update"; call.payload = payload; return b; },
      delete: () => { call.op = "delete"; return b; },
      eq: (c: string, v: unknown) => { call.filters.push(["eq", c, v]); return b; },
      in: (c: string, v: unknown) => { call.filters.push(["in", c, v]); return b; },
      order: () => b,
      limit: () => b,
      maybeSingle: () => Promise.resolve(resolve()),
      single: () => Promise.resolve(resolve()),
      then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) => Promise.resolve(resolve()).then(ok, err),
    };
    return b;
  }

  return {
    calls,
    rpcCalls,
    client: {
      from: (t: string) => builder(t),
      rpc: (fn: string, args: unknown) => { rpcCalls.push({ fn, args }); return Promise.resolve({ data: true, error: null }); },
    },
  };
}
