/**
 * A tiny supabase-js-compatible query builder backed by PGlite, so the real
 * routes and server actions run against the real migrations, with RLS, as a
 * chosen role. Supports only what this app uses.
 */
import type { PGlite } from "@electric-sql/pglite";

type Role = "anon" | "authenticated" | "service_role";
type Result = { data: unknown; error: { code?: string; message: string } | null };

let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

async function run(db: PGlite, role: Role, uid: string | null, sql: string, params: unknown[]) {
  return serial(() =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ""]);
      await tx.exec(`set local role ${role}`);
      return tx.query<Record<string, unknown>>(sql, params);
    }),
  );
}

const ident = (c: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(c)) throw new Error(`unsupported column expression: ${c}`);
  return c;
};
const cols = (s?: string) => (!s || s.trim() === "*" ? "*" : s.split(",").map((c) => ident(c.trim())).join(", "));
const val = (v: unknown) => (v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) ? JSON.stringify(v) : v);

export function pgClient(db: PGlite, role: Role, uid: string | null = null) {
  function from(table: string) {
    ident(table);
    let op: "select" | "insert" | "update" | "delete" = "select";
    let selectCols = "*";
    let returning: string | null = null;
    let payload: Record<string, unknown> = {};
    const where: string[] = [];
    const params: unknown[] = [];
    let orderBy = "";
    let limitN = "";
    let single: "one" | "maybe" | null = null;

    const p = (v: unknown) => { params.push(val(v)); return `$${params.length}`; };

    async function exec(): Promise<Result> {
      let sql: string;
      const w = where.length ? ` where ${where.join(" and ")}` : "";
      if (op === "select") sql = `select ${selectCols} from public.${table}${w}${orderBy}${limitN}`;
      else if (op === "insert") {
        const keys = Object.keys(payload).map(ident);
        const vals = keys.map((k) => p(payload[k]));
        sql = `insert into public.${table} (${keys.join(", ")}) values (${vals.join(", ")})${returning ? ` returning ${returning}` : ""}`;
      } else if (op === "update") {
        // update params must come before where params: rebuild
        const setParts: string[] = [];
        const whereParams = params.splice(0, params.length);
        for (const [k, v] of Object.entries(payload)) { params.push(val(v)); setParts.push(`${ident(k)} = $${params.length}`); }
        const offset = params.length;
        const w2 = where.map((cl) => cl.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + offset}`));
        params.push(...whereParams);
        sql = `update public.${table} set ${setParts.join(", ")}${w2.length ? ` where ${w2.join(" and ")}` : ""}${returning ? ` returning ${returning}` : ""}`;
      } else sql = `delete from public.${table}${w}`;

      try {
        const res = await run(db, role, uid, sql, params);
        let data: unknown = op === "select" || returning ? res.rows : null;
        if (single) {
          const rows = res.rows;
          if (single === "one" && rows.length !== 1) return { data: null, error: { code: "PGRST116", message: `expected 1 row, got ${rows.length}` } };
          if (rows.length > 1) return { data: null, error: { code: "PGRST116", message: "multiple rows" } };
          data = rows[0] ?? null;
        }
        return { data, error: null };
      } catch (e) {
        const err = e as { code?: string; message: string };
        return { data: null, error: { code: err.code, message: err.message } };
      }
    }

    const b = {
      select(c?: string) { if (op === "select") selectCols = cols(c); else returning = cols(c); return b; },
      insert(v: Record<string, unknown>) { op = "insert"; payload = v; return b; },
      update(v: Record<string, unknown>) { op = "update"; payload = v; return b; },
      delete() { op = "delete"; return b; },
      eq(c: string, v: unknown) { where.push(`${ident(c)} = ${p(v)}`); return b; },
      in(c: string, v: unknown[]) { where.push(`${ident(c)}::text = any(${p(v.map(String))}::text[])`); return b; },
      not(c: string, opr: string, v: unknown) { if (opr === "is" && v === null) where.push(`${ident(c)} is not null`); return b; },
      order(c: string, o?: { ascending?: boolean }) { orderBy = `${orderBy ? orderBy + "," : " order by"} ${ident(c)} ${o?.ascending === false ? "desc" : "asc"}`; return b; },
      limit(n: number) { limitN = ` limit ${Math.floor(n)}`; return b; },
      maybeSingle() { single = "maybe"; return exec(); },
      single() { single = "one"; return exec(); },
      then<T>(ok: (r: Result) => T, err?: (e: unknown) => T) { return exec().then(ok, err); },
    };
    return b;
  }

  async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<Result> {
    ident(fn);
    const keys = Object.keys(args).map(ident);
    const sql = `select * from public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
    try {
      const res = await run(db, role, uid, sql, keys.map((k) => val(args[k])));
      const first = res.rows[0];
      const scalar = first && Object.keys(first).length === 1 && fn in first;
      return { data: scalar ? first![fn] : res.rows, error: null };
    } catch (e) {
      const err = e as { code?: string; message: string };
      return { data: null, error: { code: err.code, message: err.message } };
    }
  }

  return { from, rpc };
}
