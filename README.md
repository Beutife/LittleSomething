# LittleSomething

**Give a little. Make someone's day.**

A mobile-first gifting and celebration platform for Nigeria. Creators publish a celebration page at `/u/<username>` and receive monetary gifts, wishlist contributions, group-goal contributions and notes. Visitors need no account to take part.

**Stack:** Next.js 15 (App Router, TypeScript) · Supabase (Postgres, Auth, Storage, RLS) · Paystack · Tailwind CSS · Vitest + PGlite

---

## 1. How money moves

**Default: direct bank transfer. Free, no payment processor.**

1. The creator adds their bank name, 10-digit account number and account name under **Dashboard → Receive gifts**.
2. A supporter picks an amount and taps **Show bank details**. The server creates a gift record and only then reveals the account details, plus a short transfer note such as `LS-7KQ2ZP`. The details are never in the public page HTML.
3. The supporter transfers from their banking app and taps **I've sent it**. The gift becomes `externally_reported`, which does **not** count as received.
4. The creator checks their bank alert and taps **I received it** under **Gifts → Needs your check**. The gift becomes `creator_confirmed`, goal and wishlist progress update, and the supporter's note appears on the wall.

LittleSomething never touches the money and takes no fee. Supporters may pay their own bank's transfer charge.

**Optional, switched off: Paystack.** Paystack Popup checkout with automatic verification and an optional platform fee is still in the code (`src/lib/paystack/`, `src/app/api/payments/`). It is controlled by the `platform_split_payments` flag in `/admin → settings`, and needs a live, activated Paystack business. The mode order is: bank transfer (if the creator added details), then Paystack, then a legacy personal payment link.

## 2. Local setup

```bash
npm install
cp .env.example .env.local      # fill in values (see section 4)
npm run dev                     # http://localhost:3000
npm test                        # 132 tests: unit, RLS on real Postgres (PGlite), and an end-to-end payment flow
npm run typecheck && npm run build
```

### Supabase

1. Create a project at supabase.com (pick the region closest to Nigeria, for example `eu-west`).
2. Apply the migrations in `supabase/migrations/`, in order. Either:
   - with the CLI: `npx supabase link --project-ref <ref>` and then `npx supabase db push`, or
   - paste each file into **SQL Editor**, oldest first.
3. **Auth → URL Configuration:** set Site URL to your domain, and add `https://<domain>/auth/callback` to the Redirect URLs.
4. **Auth → Providers → Email:** keep "Confirm email" on.
5. Make yourself an admin (this is the only way to become one):
   ```sql
   insert into public.admin_roles (user_id, role)
   select id, 'admin' from auth.users where email = 'you@example.com';
   ```

### Paystack

1. Create or verify your business at dashboard.paystack.com and copy the **test** secret key into `PAYSTACK_SECRET_KEY`.
2. **Settings → API Keys & Webhooks:** set the webhook URL to `https://<domain>/api/paystack/webhook`. Paystack sends payment confirmations here.
3. Ask Paystack support to enable **split payments / subaccounts** for your business, and explain the model: creators get 90% and LittleSomething gets 10%.

## 3. Deploy to Vercel

1. Push to GitHub. The `.gitignore` already excludes `.env*`.
2. Import the repo in Vercel and add every variable from `.env.example` (section 4).
3. Set `NEXT_PUBLIC_SITE_URL` to the production URL, for example `https://littlesomething.vercel.app`.
4. Deploy, then update the Supabase Auth URLs and the Paystack webhook URL to the production domain.

## 4. Environment variables

| Variable | Where it is used | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | no |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server (RLS applies) | no |
| `NEXT_PUBLIC_SITE_URL` | callbacks, share links | no |
| `SUPABASE_SERVICE_ROLE_KEY` | server only (`src/lib/supabase/admin.ts`, guarded by `server-only`) | **yes** |
| `PAYSTACK_SECRET_KEY` | server only (`src/lib/paystack/client.ts`, webhook) | **yes** |
| `RATE_LIMIT_SALT` | server only, hashes IPs | **yes** |
| `PAYSTACK_SPLIT_PAYMENTS_APPROVED` | server gate for split payments / gifts | no |
| `PLATFORM_FEE_PERCENT` | LittleSomething's share of each gift (default 10) | no |

## 5. Testing payments today, then going live

**Test mode (works now):** with an `sk_test_` key, split payments run without Paystack's live approval, because no real money moves. Steps:
1. Make yourself admin (section 2), then go to `/admin → settings` and turn on `platform_split_payments`.
2. As a creator, go to Dashboard → Payouts and connect a bank account. In test mode, Paystack accepts its documented test account numbers; real account resolution may be limited on test keys.
3. Open your page `/u/<username>`, send a gift, and pay in the Popup with a Paystack test card.
4. The gift shows as verified, the goal or wishlist progress moves, and the note appears on the wall.

**Going live:**
1. With **test** keys, connect a payout account, using one of Paystack's test bank accounts. Then send a gift through Popup with a test card, and check that the gift is `verified` and the split appears in the Paystack dashboard.
2. Once Paystack approves split payments on your live business, switch to the **live** secret key and set `PAYSTACK_SPLIT_PAYMENTS_APPROVED=true`, then redeploy.
3. Turn on `platform_split_payments` in `/admin → settings`.
4. Monitor `/admin → payouts`: pausing a creator also deactivates their subaccount at Paystack. Also monitor `/admin → payments` for mismatches.

## 6. Sharing your page

After choosing a username and publishing, the dashboard Overview shows **Your page link** (`<NEXT_PUBLIC_SITE_URL>/u/<username>`), with Copy, Share, WhatsApp, Post on X and Open buttons. Before you publish, the link is shown with a reminder to publish first.

## 7. Project map

```
supabase/migrations/   schema · functions/triggers · RLS + column grants · storage + seed
src/app/api/gifts      POST create gift + initialise Paystack split, returns access_code for Popup
src/app/api/payments/verify   server-side verification after Popup success
src/app/dashboard/payments    payout-account onboarding (resolve → confirm → subaccount)
src/app/api/gifts/report   Mode A "I've paid" (needs one-time claim token)
src/app/api/notes      free notes · src/app/api/reports  abuse reports
src/app/api/paystack/webhook   signature check → idempotency → server re-verify
src/app/pay/callback   redirect landing; verifies server-side, never trusts the redirect
src/lib/payments/      status machine · mode selection · sync planning + applying
src/lib/paystack/      HTTP client (server-only) · signature · verification rules
src/app/dashboard/     creator area (server actions under RLS)
src/app/admin/         moderation, payment monitoring, flags, payouts, legal pages
tests/                 unit + route tests; tests/db probes RLS on PGlite; tests/e2e runs the whole payment journey
```

## 8. Known limitations / next steps

- Rate limiting uses Postgres (fixed window per IP hash). Under heavy traffic, consider Upstash Redis or Vercel's firewall, and add a CAPTCHA such as Cloudflare Turnstile to public forms.
- Changing a payout account is a fraud target. Changes are rate-limited and audit-logged; consider an email alert to the creator on every change.
- Paystack fees shown to visitors are estimates for Nigerian cards (1.5% + ₦100, ₦100 waived under ₦2,500, capped at ₦2,000). International cards cost more. Update `src/lib/fees.ts` if Paystack's pricing changes.
- The Terms and Privacy text are templates. Have them reviewed against the Nigeria Data Protection Act 2023 before launch.
- No email notifications yet (for example "you received a gift"). Supabase Edge Functions plus Resend would be a natural next step.
