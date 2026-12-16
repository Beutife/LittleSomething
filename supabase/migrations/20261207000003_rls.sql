-- LittleSomething — Row Level Security and column privileges
--
-- Principles
--  * RLS is enabled on every table.
--  * anon/authenticated never insert gifts, messages, reports or payment rows
--    directly: public submissions go through server routes that validate input
--    and use the service role.
--  * Column-level grants stop creators from writing moderation fields,
--    progress counters or subaccount verification fields.

alter table public.profiles                enable row level security;
alter table public.celebrations            enable row level security;
alter table public.wishlist_items          enable row level security;
alter table public.gift_goals              enable row level security;
alter table public.gifts                   enable row level security;
alter table public.goal_contributions      enable row level security;
alter table public.messages                enable row level security;
alter table public.payment_records         enable row level security;
alter table public.webhook_events          enable row level security;
alter table public.creator_payment_methods enable row level security;
alter table public.reports                 enable row level security;
alter table public.admin_roles             enable row level security;
alter table public.feature_flags           enable row level security;
alter table public.legal_pages             enable row level security;
alter table public.rate_limits             enable row level security;
alter table public.audit_log               enable row level security;

-- Start from zero privileges for client roles, then grant precisely.
revoke all on all tables in schema public from anon, authenticated;

-- Helper: is a celebration publicly visible?
create or replace function public.celebration_is_public(p_celebration_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.celebrations c
    join public.profiles p on p.id = c.owner_id
    where c.id = p_celebration_id
      and c.is_published and not c.is_suspended and not p.is_suspended
      and p.username is not null
  );
$$;

-- ---------------------------------------------------------------------------
-- profiles: public columns only; owners update safe columns
-- ---------------------------------------------------------------------------
grant select (id, username, display_name, avatar_url, bio, social_links, created_at)
  on public.profiles to anon, authenticated;
grant select (is_suspended, suspension_reason, updated_at) on public.profiles to authenticated;
grant update (username, display_name, avatar_url, bio, social_links) on public.profiles to authenticated;

create policy profiles_public_read on public.profiles for select to anon, authenticated
  using (username is not null and not is_suspended);
create policy profiles_owner_read on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_owner_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- celebrations
-- ---------------------------------------------------------------------------
grant select (id, owner_id, type, title, description, celebration_date, theme, is_published, published_at, created_at)
  on public.celebrations to anon, authenticated;
grant select (is_suspended, suspension_reason, updated_at) on public.celebrations to authenticated;
grant insert (owner_id, type, title, description, celebration_date, theme, is_published)
  on public.celebrations to authenticated;
grant update (type, title, description, celebration_date, theme, is_published)
  on public.celebrations to authenticated;

create policy celebrations_public_read on public.celebrations for select to anon, authenticated
  using (public.celebration_is_public(id));
create policy celebrations_owner_read on public.celebrations for select to authenticated
  using (owner_id = auth.uid());
create policy celebrations_owner_insert on public.celebrations for insert to authenticated
  with check (owner_id = auth.uid());
create policy celebrations_owner_update on public.celebrations for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- wishlist_items / gift_goals
-- ---------------------------------------------------------------------------
grant select on public.wishlist_items to anon, authenticated;
grant insert (celebration_id, owner_id, name, description, image_url, target_amount_kobo, external_url, priority, is_active, sort_order)
  on public.wishlist_items to authenticated;
grant update (name, description, image_url, target_amount_kobo, external_url, priority, is_active, sort_order)
  on public.wishlist_items to authenticated;
grant delete on public.wishlist_items to authenticated;

create policy wishlist_public_read on public.wishlist_items for select to anon, authenticated
  using (is_active and public.celebration_is_public(celebration_id));
create policy wishlist_owner_all_read on public.wishlist_items for select to authenticated
  using (owner_id = auth.uid());
create policy wishlist_owner_insert on public.wishlist_items for insert to authenticated
  with check (owner_id = auth.uid() and exists (
    select 1 from public.celebrations c where c.id = celebration_id and c.owner_id = auth.uid()));
create policy wishlist_owner_update on public.wishlist_items for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy wishlist_owner_delete on public.wishlist_items for delete to authenticated
  using (owner_id = auth.uid());

grant select on public.gift_goals to anon, authenticated;
grant insert (celebration_id, owner_id, title, description, target_amount_kobo, deadline, is_active)
  on public.gift_goals to authenticated;
grant update (title, description, target_amount_kobo, deadline, is_active)
  on public.gift_goals to authenticated;
grant delete on public.gift_goals to authenticated;

create policy goals_public_read on public.gift_goals for select to anon, authenticated
  using (is_active and public.celebration_is_public(celebration_id));
create policy goals_owner_read on public.gift_goals for select to authenticated
  using (owner_id = auth.uid());
create policy goals_owner_insert on public.gift_goals for insert to authenticated
  with check (owner_id = auth.uid() and exists (
    select 1 from public.celebrations c where c.id = celebration_id and c.owner_id = auth.uid()));
create policy goals_owner_update on public.gift_goals for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy goals_owner_delete on public.gift_goals for delete to authenticated
  using (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- gifts: recipients read their own; no client writes (server + RPC only)
-- ---------------------------------------------------------------------------
grant select (id, celebration_id, recipient_id, kind, wishlist_item_id, goal_id, amount_kobo, currency,
              supporter_name, supporter_email, is_anonymous, status, payment_mode, reference,
              status_reason, confirmed_at, created_at, updated_at)
  on public.gifts to authenticated;
create policy gifts_recipient_read on public.gifts for select to authenticated
  using (recipient_id = auth.uid());

grant select on public.goal_contributions to authenticated;
create policy goal_contributions_owner_read on public.goal_contributions for select to authenticated
  using (exists (select 1 from public.gift_goals g where g.id = goal_id and g.owner_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- messages: public wall shows only public, paid-or-free, unhidden notes
-- ---------------------------------------------------------------------------
grant select (id, celebration_id, author_name, is_anonymous, body, visibility, created_at)
  on public.messages to anon;
grant select on public.messages to authenticated;
grant update (is_hidden) on public.messages to authenticated;

create policy messages_public_wall on public.messages for select to anon, authenticated
  using (visibility = 'public' and not awaiting_payment and not is_hidden
         and moderation_status = 'visible' and public.celebration_is_public(celebration_id));
create policy messages_recipient_read on public.messages for select to authenticated
  using (recipient_id = auth.uid() and not awaiting_payment);
create policy messages_recipient_hide on public.messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- ---------------------------------------------------------------------------
-- creator_payment_methods: owner reads own; can only set link + preferred mode
-- ---------------------------------------------------------------------------
grant select on public.creator_payment_methods to authenticated;
grant update (paystack_payment_link, preferred_mode) on public.creator_payment_methods to authenticated;
create policy cpm_owner_read on public.creator_payment_methods for select to authenticated
  using (owner_id = auth.uid());
create policy cpm_owner_update on public.creator_payment_methods for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- feature flags and legal pages: public read, admin writes via server
-- ---------------------------------------------------------------------------
grant select (key, enabled, description) on public.feature_flags to anon, authenticated;
create policy flags_read on public.feature_flags for select to anon, authenticated using (true);

grant select on public.legal_pages to anon, authenticated;
create policy legal_read on public.legal_pages for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- admin_roles: a user may see their own role (for UI only; checks are server-side)
-- ---------------------------------------------------------------------------
grant select on public.admin_roles to authenticated;
create policy admin_roles_self_read on public.admin_roles for select to authenticated
  using (user_id = auth.uid());

-- payment_records, webhook_events, reports, rate_limits, audit_log:
-- no grants to anon/authenticated => only the service role (server) can access.

-- Functions: lock down helpers
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated, service_role;
grant execute on function public.celebration_is_public(uuid) to anon, authenticated, service_role;
