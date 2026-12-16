-- LittleSomething — storage bucket, feature flags, default legal pages

-- Public images (avatars, wishlist photos). Size and type are enforced by
-- Supabase Storage itself, in addition to client-side checks.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-media', 'public-media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Users may only write inside a folder named after their own user id.
create policy "media owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media owner update" on storage.objects for update to authenticated
  using (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'public-media');

-- Feature flags. Platform split payments start DISABLED.
insert into public.feature_flags (key, enabled, description) values
  ('creator_payment_links', true,
   'Mode A: visitors are redirected to the creator''s own Paystack payment link.'),
  ('platform_split_payments', false,
   'Mode B: Paystack split payments to verified creator subaccounts. Also requires PAYSTACK_SPLIT_PAYMENTS_APPROVED=true on the server.')
on conflict (key) do nothing;

insert into public.legal_pages (slug, title, body) values
('terms', 'Terms of Use',
'These terms are a starting template. Have them reviewed by a Nigerian lawyer before launch.

1. What LittleSomething is
LittleSomething lets people create a celebration page and receive gifts and messages. LittleSomething does not buy, ship or deliver products. Wishlist links open the seller''s own website.

2. Payments
Payments are processed by Paystack. When a creator uses their own Paystack payment link, the payment goes directly to the creator''s Paystack account and is governed by that account. LittleSomething does not hold gift money in its own balance.

3. Acceptable use
You may not use LittleSomething for fraud, impersonation, harassment, or anything illegal. We may suspend pages that break these rules.

4. Refunds
Gifts are voluntary. Refund requests should be sent to the creator; payment disputes are handled through Paystack.

5. Contact
Add a contact email here.'),
('privacy', 'Privacy Policy',
'This policy is a starting template. Have it reviewed against the Nigeria Data Protection Act 2023 before launch.

What we collect: account email, profile details you choose to share, gifts and messages sent through your page, and limited technical data (such as a salted hash of IP addresses for spam protection).

What is public: your username, display name, photo, bio, celebration details, wishlist, goals and public messages. Private notes, supporter emails and payment details are never public.

Payments: card and bank details are handled by Paystack and never stored by LittleSomething.

Your rights: you can ask to access, correct or delete your data. Add a contact email here.')
on conflict (slug) do nothing;
