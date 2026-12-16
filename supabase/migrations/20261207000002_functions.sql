-- LittleSomething — functions and triggers

-- ---------------------------------------------------------------------------
-- Admin check (role table only; never a signup field)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admin_roles where user_id = uid);
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> profile + empty payment method row
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_name text;
begin
  v_name := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
                          split_part(new.email, '@', 1), 'Friend'), 60);
  insert into public.profiles (id, display_name) values (new.id, v_name)
    on conflict (id) do nothing;
  insert into public.creator_payment_methods (owner_id) values (new.id)
    on conflict (owner_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Celebration publish timestamp
-- ---------------------------------------------------------------------------
create or replace function public.celebrations_publish_stamp()
returns trigger language plpgsql as $$
begin
  if new.is_published and (old is null or not old.is_published) then
    new.published_at = now();
  end if;
  return new;
end $$;

create trigger celebrations_publish_stamp before insert or update on public.celebrations
  for each row execute function public.celebrations_publish_stamp();

-- ---------------------------------------------------------------------------
-- Gift status state machine (defence in depth; the app enforces the same rules)
-- ---------------------------------------------------------------------------
create or replace function public.gift_status_transition_allowed(
  from_status public.gift_status, to_status public.gift_status
) returns boolean language sql immutable as $$
  select from_status = to_status or case from_status
    when 'pending'             then to_status in ('verified', 'failed', 'abandoned')
    when 'abandoned'           then to_status in ('verified', 'failed')
    when 'failed'              then to_status in ('verified')
    when 'awaiting_external'   then to_status in ('externally_reported', 'creator_confirmed', 'creator_rejected', 'abandoned')
    when 'externally_reported' then to_status in ('creator_confirmed', 'creator_rejected')
    when 'creator_rejected'    then to_status in ('creator_confirmed')
    else false  -- verified and creator_confirmed are terminal
  end;
$$;

create or replace function public.gifts_guard_and_apply()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  was_confirmed boolean;
  is_confirmed boolean;
begin
  -- Immutable fields after creation
  if new.amount_kobo <> old.amount_kobo or new.currency <> old.currency
     or new.reference <> old.reference or new.recipient_id <> old.recipient_id
     or new.payment_mode <> old.payment_mode or new.celebration_id <> old.celebration_id then
    raise exception 'gift core fields are immutable';
  end if;

  if not public.gift_status_transition_allowed(old.status, new.status) then
    raise exception 'invalid gift status transition % -> %', old.status, new.status;
  end if;

  was_confirmed := old.status in ('verified', 'creator_confirmed');
  is_confirmed  := new.status in ('verified', 'creator_confirmed');

  if is_confirmed and not was_confirmed then
    new.confirmed_at := now();

    -- Release any note attached to this gift
    update public.messages set awaiting_payment = false where gift_id = new.id;

    if new.wishlist_item_id is not null then
      update public.wishlist_items
         set raised_kobo = raised_kobo + new.amount_kobo,
             contributor_count = contributor_count + 1
       where id = new.wishlist_item_id;
    end if;

    if new.goal_id is not null then
      insert into public.goal_contributions (goal_id, gift_id, amount_kobo)
        values (new.goal_id, new.id, new.amount_kobo)
        on conflict (gift_id) do nothing;
      if found then
        update public.gift_goals
           set raised_kobo = raised_kobo + new.amount_kobo,
               contributor_count = contributor_count + 1
         where id = new.goal_id;
      end if;
    end if;
  end if;

  return new;
end $$;

create trigger gifts_guard_and_apply before update on public.gifts
  for each row execute function public.gifts_guard_and_apply();

-- ---------------------------------------------------------------------------
-- Creator reviews a gift sent through their own payment link (Mode A)
-- ---------------------------------------------------------------------------
create or replace function public.creator_review_external_gift(p_gift_id uuid, p_received boolean)
returns public.gift_status
language plpgsql security definer set search_path = public
as $$
declare
  v_gift public.gifts;
  v_new public.gift_status;
begin
  select * into v_gift from public.gifts where id = p_gift_id for update;
  if not found or v_gift.recipient_id <> auth.uid() then
    raise exception 'gift not found';
  end if;
  if v_gift.payment_mode <> 'creator_link' then
    raise exception 'only payment-link gifts can be confirmed manually';
  end if;
  if v_gift.status not in ('awaiting_external', 'externally_reported', 'creator_rejected') then
    raise exception 'gift cannot be reviewed in status %', v_gift.status;
  end if;

  v_new := case when p_received then 'creator_confirmed'::public.gift_status
                else 'creator_rejected'::public.gift_status end;
  update public.gifts set status = v_new,
         status_reason = case when p_received then 'Creator confirmed receipt' else 'Creator did not receive payment' end
   where id = p_gift_id;
  return v_new;
end $$;

revoke all on function public.creator_review_external_gift(uuid, boolean) from public, anon;
grant execute on function public.creator_review_external_gift(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Fixed-window rate limiter (called by the server with the service role)
-- ---------------------------------------------------------------------------
create or replace function public.check_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;

  -- opportunistic cleanup
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_count <= p_max;
end $$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Creator dashboard summary (confirmed gifts only)
-- ---------------------------------------------------------------------------
create or replace function public.creator_gift_summary()
returns table (total_confirmed_kobo bigint, confirmed_count bigint, supporter_count bigint, awaiting_review_count bigint)
language sql stable security definer set search_path = public
as $$
  select
    coalesce(sum(amount_kobo) filter (where status in ('verified', 'creator_confirmed')), 0)::bigint,
    count(*) filter (where status in ('verified', 'creator_confirmed')),
    count(distinct coalesce(lower(supporter_email), id::text)) filter (where status in ('verified', 'creator_confirmed')),
    count(*) filter (where status in ('awaiting_external', 'externally_reported'))
  from public.gifts
  where recipient_id = auth.uid();
$$;

revoke all on function public.creator_gift_summary() from public, anon;
grant execute on function public.creator_gift_summary() to authenticated;
