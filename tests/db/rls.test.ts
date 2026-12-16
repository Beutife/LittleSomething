/**
 * Runs the real migrations on an in-process Postgres (PGlite) and checks RLS,
 * column privileges and the gift trigger as anon, creator and attacker roles.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";

const root = path.join(__dirname, "../..");
const db = new PGlite({ extensions: { citext } });

const CREATOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function as<T>(role: "anon" | "authenticated" | "service_role", uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${role};`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role;");
  }
}
const fails = async (p: Promise<unknown>) => expect(p).rejects.toThrow();

let celebrationId = "";
let goalId = "";
let itemId = "";

beforeAll(async () => {
  await db.exec(readFileSync(path.join(__dirname, "supabase-stubs.sql"), "utf8"));
  const dir = path.join(root, "supabase/migrations");
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(path.join(dir, f), "utf8"));
  // service_role needs table privileges like in Supabase
  await db.exec("grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role;");

  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${CREATOR}', 'beulah@example.com', '{"display_name":"Beulah"}'),
    ('${OTHER}', 'mallory@example.com', '{"display_name":"Mallory"}');`);
  await as("authenticated", CREATOR, `update public.profiles set username = 'beulah' where id = $1`, [CREATOR]);
  const c = await as<{ id: string }>("authenticated", CREATOR,
    `insert into public.celebrations (owner_id, title, is_published) values ($1, 'Beulah''s Convocation', true) returning id`, [CREATOR]);
  celebrationId = c[0]!.id;
  goalId = (await as<{ id: string }>("authenticated", CREATOR,
    `insert into public.gift_goals (celebration_id, owner_id, title, target_amount_kobo) values ($1, $2, 'Laptop', 50000000) returning id`, [celebrationId, CREATOR]))[0]!.id;
  itemId = (await as<{ id: string }>("authenticated", CREATOR,
    `insert into public.wishlist_items (celebration_id, owner_id, name, target_amount_kobo) values ($1, $2, 'Books', 2000000) returning id`, [celebrationId, CREATOR]))[0]!.id;
}, 60_000);

describe("signup trigger", () => {
  it("creates a profile and payment-method row for each new user", async () => {
    const rows = await as<{ n: number }>("service_role", null, `select count(*)::int n from public.creator_payment_methods`);
    expect(rows[0]!.n).toBe(2);
  });
});

describe("profiles and celebrations", () => {
  it("anon can read public profile columns but not moderation fields", async () => {
    expect(await as("anon", null, `select username, display_name from public.profiles where username = 'beulah'`)).toHaveLength(1);
    await fails(as("anon", null, `select is_suspended from public.profiles`));
  });
  it("a user cannot edit someone else's profile or page", async () => {
    await as("authenticated", OTHER, `update public.profiles set display_name = 'hacked' where id = $1`, [CREATOR]);
    await as("authenticated", OTHER, `update public.celebrations set title = 'hacked' where owner_id = $1`, [CREATOR]);
    const r = await as<{ display_name: string; title: string }>("service_role", null,
      `select p.display_name, c.title from public.profiles p join public.celebrations c on c.owner_id = p.id where p.id = $1`, [CREATOR]);
    expect(r[0]).toEqual({ display_name: "Beulah", title: "Beulah's Convocation" });
  });
  it("creators cannot un-suspend themselves or edit counters", async () => {
    await fails(as("authenticated", CREATOR, `update public.celebrations set is_suspended = false where owner_id = $1`, [CREATOR]));
    await fails(as("authenticated", CREATOR, `update public.profiles set is_suspended = false where id = $1`, [CREATOR]));
    await fails(as("authenticated", CREATOR, `update public.gift_goals set raised_kobo = 99999999 where id = $1`, [goalId]));
  });
  it("creators cannot mark their own subaccount as verified", async () => {
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set subaccount_status = 'verified' where owner_id = $1`, [CREATOR]));
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set paystack_subaccount_code = 'ACCT_x' where owner_id = $1`, [CREATOR]));
  });
  it("bank transfer details: owner can set them; DB rejects bad numbers; nobody else can read them", async () => {
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set transfer_account_number = '12ab' where owner_id = $1`, [CREATOR]));
    await as("authenticated", CREATOR, `update public.creator_payment_methods set transfer_bank_name = 'OPay', transfer_account_number = '8031234567', transfer_account_name = 'BEULAH UDE' where owner_id = $1`, [CREATOR]);
    expect(await as("authenticated", OTHER, `select transfer_account_number from public.creator_payment_methods where owner_id = $1`, [CREATOR])).toHaveLength(0);
    await fails(as("anon", null, `select transfer_account_number from public.creator_payment_methods`));
    await as("authenticated", OTHER, `update public.creator_payment_methods set transfer_account_number = '0000000000' where owner_id = $1`, [CREATOR]);
    const r = await as<{ n: string }>("service_role", null, `select transfer_account_number n from public.creator_payment_methods where owner_id = $1`, [CREATOR]);
    expect(r[0]!.n).toBe("8031234567");
  });
  it("creators cannot write payout fields or their own platform percentage", async () => {
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set platform_percentage = 0 where owner_id = $1`, [CREATOR]));
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set settlement_account_name = 'X' where owner_id = $1`, [CREATOR]));
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set settlement_bank_code = '044' where owner_id = $1`, [CREATOR]));
  });
  it("personal payment links are off by default; split is off until approved", async () => {
    const f = await as<{ key: string; enabled: boolean }>("anon", null, `select key, enabled from public.feature_flags order by key`);
    expect(f).toEqual([
      { key: "bank_transfers", enabled: true },
      { key: "creator_payment_links", enabled: false },
      { key: "platform_split_payments", enabled: false },
    ]);
  });
  it("rejects non-Paystack payment links at the database level", async () => {
    await fails(as("authenticated", CREATOR, `update public.creator_payment_methods set paystack_payment_link = 'https://evil.ng/pay' where owner_id = $1`, [CREATOR]));
    await as("authenticated", CREATOR, `update public.creator_payment_methods set paystack_payment_link = 'https://paystack.com/pay/beulah' where owner_id = $1`, [CREATOR]);
  });
  it("other users cannot read a creator's payment settings", async () => {
    expect(await as("authenticated", OTHER, `select * from public.creator_payment_methods where owner_id = $1`, [CREATOR])).toHaveLength(0);
    await fails(as("anon", null, `select * from public.creator_payment_methods`));
  });
  it("suspended pages disappear from public view", async () => {
    await as("service_role", null, `update public.celebrations set is_suspended = true where id = $1`, [celebrationId]);
    expect(await as("anon", null, `select id from public.celebrations`)).toHaveLength(0);
    expect(await as("anon", null, `select id from public.gift_goals`)).toHaveLength(0);
    await as("service_role", null, `update public.celebrations set is_suspended = false where id = $1`, [celebrationId]);
    expect(await as("anon", null, `select id from public.celebrations`)).toHaveLength(1);
  });
  it("users cannot add wishlist items to another creator's page", async () => {
    await fails(as("authenticated", OTHER,
      `insert into public.wishlist_items (celebration_id, owner_id, name, target_amount_kobo) values ($1, $2, 'x', 10000)`, [celebrationId, OTHER]));
  });
});

describe("gifts, messages and payments", () => {
  it("anon and authenticated users cannot create gifts, notes or payment records directly", async () => {
    const gift = `insert into public.gifts (celebration_id, recipient_id, kind, amount_kobo, status, payment_mode, reference)
                  values ($1, $2, 'gift', 10000, 'verified', 'creator_link', 'LS_aaaaaaaaaaaaaaaaaaaa')`;
    await fails(as("anon", null, gift, [celebrationId, CREATOR]));
    await fails(as("authenticated", CREATOR, gift, [celebrationId, CREATOR]));
    await fails(as("anon", null, `insert into public.messages (celebration_id, recipient_id, body) values ($1, $2, 'hi')`, [celebrationId, CREATOR]));
    await fails(as("anon", null, `select * from public.payment_records`));
    await fails(as("authenticated", CREATOR, `select * from public.payment_records`));
    await fails(as("anon", null, `select * from public.gifts`));
  });

  it("confirming a goal gift updates progress exactly once and releases its note", async () => {
    const g = await as<{ id: string }>("service_role", null,
      `insert into public.gifts (celebration_id, recipient_id, kind, goal_id, amount_kobo, status, payment_mode, reference)
       values ($1, $2, 'goal', $3, 500000, 'pending', 'platform_split', 'LS_goalgift0000000000001') returning id`, [celebrationId, CREATOR, goalId]);
    const giftId = g[0]!.id;
    await as("service_role", null, `insert into public.messages (celebration_id, recipient_id, gift_id, body, awaiting_payment) values ($1, $2, $3, 'congrats!', true)`, [celebrationId, CREATOR, giftId]);
    expect(await as("anon", null, `select id from public.messages where body = 'congrats!'`)).toHaveLength(0);

    await as("service_role", null, `update public.gifts set status = 'verified' where id = $1`, [giftId]);
    await as("service_role", null, `update public.gifts set status = 'verified' where id = $1`, [giftId]); // duplicate
    const goal = await as<{ raised_kobo: string; contributor_count: number }>("anon", null, `select raised_kobo, contributor_count from public.gift_goals where id = $1`, [goalId]);
    expect(Number(goal[0]!.raised_kobo)).toBe(500000);
    expect(goal[0]!.contributor_count).toBe(1);
    expect(await as("anon", null, `select id from public.messages where body = 'congrats!'`)).toHaveLength(1);
    expect(await as<{ n: number }>("service_role", null, `select count(*)::int n from public.goal_contributions`)).toEqual([{ n: 1 }]);
  });

  it("verified gifts are final and amounts are immutable", async () => {
    await fails(as("service_role", null, `update public.gifts set status = 'failed' where reference = 'LS_goalgift0000000000001'`));
    await fails(as("service_role", null, `update public.gifts set amount_kobo = 1 where reference = 'LS_goalgift0000000000001'`));
  });

  it("pending and failed gifts never count towards progress", async () => {
    await as("service_role", null,
      `insert into public.gifts (celebration_id, recipient_id, kind, wishlist_item_id, amount_kobo, status, payment_mode, reference)
       values ($1, $2, 'wishlist', $3, 70000, 'pending', 'platform_split', 'LS_wishgift0000000000001')`, [celebrationId, CREATOR, itemId]);
    await as("service_role", null, `update public.gifts set status = 'failed' where reference = 'LS_wishgift0000000000001'`);
    const item = await as<{ raised_kobo: string }>("anon", null, `select raised_kobo from public.wishlist_items where id = $1`, [itemId]);
    expect(Number(item[0]!.raised_kobo)).toBe(0);
  });

  it("only the recipient can confirm a payment-link gift, and only via the RPC", async () => {
    const g = await as<{ id: string }>("service_role", null,
      `insert into public.gifts (celebration_id, recipient_id, kind, wishlist_item_id, amount_kobo, status, payment_mode, reference)
       values ($1, $2, 'wishlist', $3, 300000, 'externally_reported', 'creator_link', 'LS_linkgift0000000000001') returning id`, [celebrationId, CREATOR, itemId]);
    const id = g[0]!.id;
    await fails(as("authenticated", OTHER, `select public.creator_review_external_gift($1, true)`, [id]));
    await fails(as("anon", null, `select public.creator_review_external_gift($1, true)`, [id]));
    await fails(as("authenticated", CREATOR, `update public.gifts set status = 'creator_confirmed' where id = $1`, [id])); // no direct writes
    expect((await as<{ status: string }>("service_role", null, `select status from public.gifts where id = $1`, [id]))[0]!.status).toBe("externally_reported");

    await as("authenticated", CREATOR, `select public.creator_review_external_gift($1, true)`, [id]);
    expect((await as<{ status: string }>("authenticated", CREATOR, `select status from public.gifts where id = $1`, [id]))[0]!.status).toBe("creator_confirmed");
    const item = await as<{ raised_kobo: string }>("anon", null, `select raised_kobo from public.wishlist_items where id = $1`, [itemId]);
    expect(Number(item[0]!.raised_kobo)).toBe(300000);
  });

  it("a creator's own Paystack-mode gift cannot be confirmed manually", async () => {
    await as("service_role", null,
      `insert into public.gifts (celebration_id, recipient_id, kind, amount_kobo, status, payment_mode, reference)
       values ($1, $2, 'gift', 100000, 'pending', 'platform_split', 'LS_splitgift000000000001')`, [celebrationId, CREATOR]);
    const id = (await as<{ id: string }>("service_role", null, `select id from public.gifts where reference = 'LS_splitgift000000000001'`))[0]!.id;
    await fails(as("authenticated", CREATOR, `select public.creator_review_external_gift($1, true)`, [id]));
  });

  it("private notes are never on the public wall; recipients see them", async () => {
    await as("service_role", null, `insert into public.messages (celebration_id, recipient_id, body, visibility) values ($1, $2, 'secret', 'private')`, [celebrationId, CREATOR]);
    expect(await as("anon", null, `select id from public.messages where body = 'secret'`)).toHaveLength(0);
    expect(await as("authenticated", OTHER, `select id from public.messages where body = 'secret'`)).toHaveLength(0);
    expect(await as("authenticated", CREATOR, `select id from public.messages where body = 'secret'`)).toHaveLength(1);
  });

  it("supporter emails are not readable by the public or other users", async () => {
    await fails(as("anon", null, `select supporter_email from public.gifts`));
    expect(await as("authenticated", OTHER, `select supporter_email from public.gifts`)).toHaveLength(0);
  });

  it("dashboard summary counts confirmed gifts only", async () => {
    const r = await as<{ total_confirmed_kobo: string; confirmed_count: string }>("authenticated", CREATOR, `select * from public.creator_gift_summary()`);
    expect(Number(r[0]!.total_confirmed_kobo)).toBe(500000 + 300000);
    expect(Number(r[0]!.confirmed_count)).toBe(2);
  });
});

describe("admin and internals", () => {
  it("users cannot grant themselves admin or flip feature flags", async () => {
    await fails(as("authenticated", OTHER, `insert into public.admin_roles (user_id, role) values ($1, 'admin')`, [OTHER]));
    await fails(as("authenticated", OTHER, `update public.feature_flags set enabled = true where key = 'platform_split_payments'`));
    const f = await as<{ enabled: boolean }>("anon", null, `select enabled from public.feature_flags where key = 'platform_split_payments'`);
    expect(f[0]!.enabled).toBe(false);
  });
  it("rate limiter is callable by the server only", async () => {
    await fails(as("anon", null, `select public.check_rate_limit('x', 1, 60)`));
    const r = await as<{ ok: boolean }>("service_role", null, `select public.check_rate_limit('k', 2, 60) ok`);
    expect(r[0]!.ok).toBe(true);
    await as("service_role", null, `select public.check_rate_limit('k', 2, 60)`);
    const r3 = await as<{ ok: boolean }>("service_role", null, `select public.check_rate_limit('k', 2, 60) ok`);
    expect(r3[0]!.ok).toBe(false);
  });
  it("storage uploads are limited to the user's own folder", async () => {
    await as("authenticated", CREATOR, `insert into storage.objects (bucket_id, name) values ('public-media', $1)`, [`${CREATOR}/a.jpg`]);
    await fails(as("authenticated", OTHER, `insert into storage.objects (bucket_id, name) values ('public-media', $1)`, [`${CREATOR}/b.jpg`]));
    const b = await as<{ file_size_limit: string; allowed_mime_types: string[] }>("service_role", null, `select file_size_limit, allowed_mime_types from storage.buckets where id = 'public-media'`);
    expect(Number(b[0]!.file_size_limit)).toBe(2097152);
    expect(b[0]!.allowed_mime_types).not.toContain("image/svg+xml");
  });
});
