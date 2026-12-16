-- LittleSomething — core schema
-- All money is stored as integer kobo (1 NGN = 100 kobo) in BIGINT columns.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.celebration_type as enum (
  'birthday', 'graduation', 'convocation', 'wedding', 'baby_shower',
  'new_job', 'business_launch', 'other'
);

create type public.page_theme as enum ('sunrise', 'plum', 'garden', 'confetti');

create type public.gift_kind as enum ('gift', 'wishlist', 'goal', 'surprise');

-- How the money moves for a single gift.
create type public.payment_mode as enum ('creator_link', 'platform_split');

-- Lifecycle of a gift. Each outcome is a separate state; only `verified`
-- (Paystack-verified, server-side) and `creator_confirmed` (creator says the
-- money arrived in their own Paystack account) count as received.
create type public.gift_status as enum (
  'pending',              -- Paystack transaction initialised, not yet verified
  'verified',             -- verified server-side with Paystack
  'failed',               -- Paystack reported failure, or verification mismatch
  'abandoned',            -- Paystack reported abandoned / visitor never paid
  'awaiting_external',    -- visitor sent to creator's own payment link
  'externally_reported',  -- visitor says they paid via creator's link (unverified)
  'creator_confirmed',    -- creator confirmed receipt in their own account
  'creator_rejected'      -- creator says the money never arrived
);

-- Status as reported by the payment provider (kept separately from gift status).
create type public.provider_status as enum (
  'initialized', 'pending', 'success', 'failed', 'abandoned', 'reversed'
);

create type public.message_visibility as enum ('public', 'private');
create type public.moderation_status as enum ('visible', 'hidden_by_admin');
create type public.subaccount_status as enum ('none', 'pending_review', 'verified', 'rejected');
create type public.report_reason as enum ('spam', 'abuse', 'fraud', 'impersonation', 'inappropriate', 'other');
create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');
create type public.admin_role as enum ('admin', 'moderator');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext unique
    check (username ~ '^[a-z0-9_]{3,30}$')
    check (username not in (
      'admin', 'api', 'auth', 'dashboard', 'u', 'terms', 'privacy', 'pay',
      'login', 'signup', 'settings', 'support', 'help', 'littlesomething', 'about'
    )),
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https://'),
  bio text check (bio is null or char_length(bio) <= 280),
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),
  is_suspended boolean not null default false,
  suspension_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- celebrations (one page per creator in v1: /u/:username)
-- ---------------------------------------------------------------------------
create table public.celebrations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  type public.celebration_type not null default 'birthday',
  title text not null check (char_length(title) between 3 and 100),
  description text check (description is null or char_length(description) <= 1000),
  celebration_date date,
  theme public.page_theme not null default 'sunrise',
  is_published boolean not null default false,
  published_at timestamptz,
  is_suspended boolean not null default false,
  suspension_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index celebrations_public_idx on public.celebrations (is_published, is_suspended);
create trigger celebrations_updated_at before update on public.celebrations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- wishlist_items
-- ---------------------------------------------------------------------------
create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  celebration_id uuid not null references public.celebrations (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (description is null or char_length(description) <= 500),
  image_url text check (image_url is null or image_url ~ '^https://'),
  target_amount_kobo bigint not null check (target_amount_kobo between 10000 and 10000000000),
  external_url text check (external_url is null or external_url ~ '^https://'),
  priority smallint check (priority is null or priority between 1 and 3),
  -- maintained by trigger from confirmed gifts only; creators cannot write these
  raised_kobo bigint not null default 0 check (raised_kobo >= 0),
  contributor_count integer not null default 0 check (contributor_count >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wishlist_items_celebration_idx on public.wishlist_items (celebration_id, is_active, sort_order);
create index wishlist_items_owner_idx on public.wishlist_items (owner_id);
create trigger wishlist_items_updated_at before update on public.wishlist_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- gift_goals
-- ---------------------------------------------------------------------------
create table public.gift_goals (
  id uuid primary key default gen_random_uuid(),
  celebration_id uuid not null references public.celebrations (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 100),
  description text check (description is null or char_length(description) <= 500),
  target_amount_kobo bigint not null check (target_amount_kobo between 10000 and 10000000000),
  deadline date,
  raised_kobo bigint not null default 0 check (raised_kobo >= 0),
  contributor_count integer not null default 0 check (contributor_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gift_goals_celebration_idx on public.gift_goals (celebration_id, is_active);
create index gift_goals_owner_idx on public.gift_goals (owner_id);
create trigger gift_goals_updated_at before update on public.gift_goals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- gifts — one row per attempted gift, created only by the server
-- ---------------------------------------------------------------------------
create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  celebration_id uuid not null references public.celebrations (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind public.gift_kind not null,
  wishlist_item_id uuid references public.wishlist_items (id) on delete set null,
  goal_id uuid references public.gift_goals (id) on delete set null,
  amount_kobo bigint not null check (amount_kobo between 10000 and 10000000000),
  currency char(3) not null default 'NGN' check (currency in ('NGN')),
  supporter_name text check (supporter_name is null or char_length(supporter_name) <= 60),
  supporter_email text check (supporter_email is null or char_length(supporter_email) <= 254),
  is_anonymous boolean not null default false,
  status public.gift_status not null,
  payment_mode public.payment_mode not null,
  reference text not null unique check (reference ~ '^LS_[A-Za-z0-9]{16,40}$'),
  external_claim_token_hash text,
  status_reason text,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gifts_target_matches_kind check (
    (kind = 'wishlist' and wishlist_item_id is not null and goal_id is null) or
    (kind = 'goal' and goal_id is not null and wishlist_item_id is null) or
    (kind in ('gift', 'surprise') and wishlist_item_id is null and goal_id is null)
    -- wishlist/goal ids can become null later via ON DELETE SET NULL
    or (kind in ('wishlist', 'goal') and wishlist_item_id is null and goal_id is null)
  )
);
create index gifts_recipient_status_idx on public.gifts (recipient_id, status, created_at desc);
create index gifts_celebration_idx on public.gifts (celebration_id);
create index gifts_wishlist_idx on public.gifts (wishlist_item_id) where wishlist_item_id is not null;
create index gifts_goal_idx on public.gifts (goal_id) where goal_id is not null;
create trigger gifts_updated_at before update on public.gifts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- goal_contributions — ledger of confirmed money allocated to goals
-- ---------------------------------------------------------------------------
create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.gift_goals (id) on delete cascade,
  gift_id uuid not null unique references public.gifts (id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  created_at timestamptz not null default now()
);
create index goal_contributions_goal_idx on public.goal_contributions (goal_id);

-- ---------------------------------------------------------------------------
-- messages (celebration wall + private notes)
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  celebration_id uuid not null references public.celebrations (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  gift_id uuid references public.gifts (id) on delete cascade,
  author_name text check (author_name is null or char_length(author_name) <= 60),
  is_anonymous boolean not null default false,
  body text not null check (char_length(body) between 1 and 500),
  visibility public.message_visibility not null default 'public',
  -- true while the linked gift is unconfirmed; hides the note everywhere
  awaiting_payment boolean not null default false,
  is_hidden boolean not null default false,           -- creator hid it
  moderation_status public.moderation_status not null default 'visible',
  created_at timestamptz not null default now(),
  constraint messages_anonymous_has_no_name check (not is_anonymous or author_name is null)
);
create index messages_wall_idx on public.messages (celebration_id, created_at desc)
  where visibility = 'public' and not awaiting_payment and not is_hidden and moderation_status = 'visible';
create index messages_recipient_idx on public.messages (recipient_id, created_at desc);

-- ---------------------------------------------------------------------------
-- payment_records — provider-side record per Paystack transaction (private)
-- ---------------------------------------------------------------------------
create table public.payment_records (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid not null references public.gifts (id) on delete cascade,
  provider text not null default 'paystack' check (provider in ('paystack')),
  reference text not null unique,
  expected_amount_kobo bigint not null check (expected_amount_kobo > 0),
  expected_currency char(3) not null default 'NGN',
  expected_subaccount text,
  status public.provider_status not null default 'initialized',
  provider_transaction_id text,
  paid_amount_kobo bigint,
  paid_currency char(3),
  fees_kobo bigint,
  channel text,
  gateway_response text,
  needs_review boolean not null default false,
  failure_reason text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payment_records_status_idx on public.payment_records (status, created_at desc);
create index payment_records_review_idx on public.payment_records (needs_review) where needs_review;
create trigger payment_records_updated_at before update on public.payment_records
  for each row execute function public.set_updated_at();

-- Webhook deliveries, for idempotency and auditing.
create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  event_key text not null,
  event_type text not null,
  reference text,
  result text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_key)
);

-- ---------------------------------------------------------------------------
-- creator_payment_methods — one row per creator (auto-created)
-- ---------------------------------------------------------------------------
create table public.creator_payment_methods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  preferred_mode public.payment_mode not null default 'creator_link',
  paystack_payment_link text check (
    paystack_payment_link is null or
    paystack_payment_link ~ '^https://(paystack\.com/pay/|paystack\.shop/)[A-Za-z0-9._~/-]+$'
  ),
  -- Set only by admins after Paystack subaccount onboarding has been verified.
  paystack_subaccount_code text check (paystack_subaccount_code is null or paystack_subaccount_code ~ '^ACCT_[A-Za-z0-9]+$'),
  subaccount_status public.subaccount_status not null default 'none',
  settlement_bank_name text,
  settlement_account_last4 text check (settlement_account_last4 is null or settlement_account_last4 ~ '^[0-9]{4}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger creator_payment_methods_updated_at before update on public.creator_payment_methods
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- reports
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  celebration_id uuid references public.celebrations (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  reporter_user_id uuid references auth.users (id) on delete set null,
  reason public.report_reason not null,
  details text check (details is null or char_length(details) <= 1000),
  status public.report_status not null default 'open',
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (celebration_id is not null or message_id is not null)
);
create index reports_status_idx on public.reports (status, created_at desc);

-- ---------------------------------------------------------------------------
-- admin_roles — granted manually (SQL), never via signup
-- ---------------------------------------------------------------------------
create table public.admin_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.admin_role not null,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- feature_flags, legal_pages, rate_limits, audit_log
-- ---------------------------------------------------------------------------
create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.legal_pages (
  slug text primary key check (slug in ('terms', 'privacy')),
  title text not null,
  body text not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
