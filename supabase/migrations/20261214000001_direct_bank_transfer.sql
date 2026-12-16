-- LittleSomething — direct bank transfer (no payment processor)
--
-- Supporters transfer straight to the creator's own bank account from their
-- banking app. LittleSomething never touches the money and charges nothing.
-- Because no processor is involved, a transfer can't be verified
-- automatically: the supporter taps "I've sent it" (externally_reported) and
-- the creator confirms it arrived (creator_confirmed). Only confirmed gifts
-- count in totals and progress.

alter type public.payment_mode add value if not exists 'bank_transfer';

alter table public.creator_payment_methods
  add column transfer_bank_name text check (transfer_bank_name is null or char_length(transfer_bank_name) between 2 and 80),
  add column transfer_account_number text check (transfer_account_number is null or transfer_account_number ~ '^[0-9]{10}$'),
  add column transfer_account_name text check (transfer_account_name is null or char_length(transfer_account_name) between 2 and 120),
  add column transfer_updated_at timestamptz;

-- Creators edit their own transfer details (row-level policy cpm_owner_update
-- already limits them to their own row). These columns are NOT readable by the
-- public: the server reveals them only to a visitor who starts a gift.
grant update (transfer_bank_name, transfer_account_number, transfer_account_name, transfer_updated_at)
  on public.creator_payment_methods to authenticated;

insert into public.feature_flags (key, enabled, description) values
  ('bank_transfers', true,
   'Direct bank transfer: supporters pay into the creator''s own bank account; the creator confirms receipt. Free, no processor.')
on conflict (key) do nothing;

-- Let creators confirm bank-transfer gifts too (previously only payment-link gifts).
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
  if v_gift.payment_mode::text not in ('creator_link', 'bank_transfer') then
    raise exception 'only payment-link or bank-transfer gifts can be confirmed manually';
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
