-- LittleSomething — creator payout accounts (Paystack subaccounts) and 90/10 split
--
-- * Creators connect a payout account in the dashboard. The bank details go
--   to Paystack over the server; only the bank name/code, the account name
--   Paystack resolved and the LAST 4 digits are stored here.
-- * Every gift is split at checkout: the creator's subaccount receives
--   (100 - platform_percentage)% and LittleSomething's main account receives
--   platform_percentage% and bears the Paystack processing fee.
-- * Personal payment links (Mode A) are switched off by default.

alter table public.creator_payment_methods
  add column settlement_bank_code text check (settlement_bank_code is null or settlement_bank_code ~ '^[0-9A-Za-z]{2,12}$'),
  add column settlement_account_name text check (settlement_account_name is null or char_length(settlement_account_name) <= 120),
  add column platform_percentage numeric(5, 2) check (platform_percentage is null or platform_percentage between 0 and 50),
  add column payout_connected_at timestamptz,
  add column payout_updated_at timestamptz;

alter table public.creator_payment_methods alter column preferred_mode set default 'platform_split';
update public.creator_payment_methods set preferred_mode = 'platform_split';

-- Record the split we asked Paystack for, so every transaction is auditable.
alter table public.payment_records
  add column expected_platform_fee_kobo bigint check (expected_platform_fee_kobo is null or expected_platform_fee_kobo >= 0),
  add column fee_bearer text check (fee_bearer is null or fee_bearer in ('account', 'subaccount'));

update public.feature_flags
   set enabled = false,
       description = 'Fallback only: send visitors to a creator''s personal Paystack payment link (unverifiable). Off by default.'
 where key = 'creator_payment_links';

update public.feature_flags
   set description = 'Paystack Popup checkout with automatic 90/10 split to verified creator payout accounts. Also requires PAYSTACK_SPLIT_PAYMENTS_APPROVED=true on the server.'
 where key = 'platform_split_payments';
