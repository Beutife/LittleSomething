# Security review notes

This file records the security controls in LittleSomething and how each one is tested.

| Risk | Control | Test |
|---|---|---|
| Fake payment success | Gifts become `verified` only after server-side `transaction/verify` with matching reference, integer kobo amount, NGN and expected subaccount. Redirects and the webhook body are never trusted | `verification.test.ts`, `webhook-route.test.ts` |
| Forged webhooks | HMAC-SHA512 over the raw body, constant-time compare | `signature.test.ts`, `webhook-route.test.ts` |
| Duplicate webhooks | Unique `webhook_events.event_key`; conditional `UPDATE ... WHERE status IN (...)`; verified is terminal; `goal_contributions.gift_id` is unique | `verification.test.ts`, `db/rls.test.ts` |
| Client-chosen amount, status, recipient or reference | Zod strips unknown fields; recipient comes from the username lookup; the reference is generated server-side; the amount is bounds-checked and converted to kobo on the server | `gifts-route.test.ts` |
| Direct DB writes via the anon key | No insert or update grants on gifts, messages, payments or reports for client roles | `db/rls.test.ts` |
| Creator inflating progress or self-verifying payouts | Column grants exclude counters, `is_suspended`, subaccount fields; Mode A confirmation goes only through an RPC that checks ownership and mode | `db/rls.test.ts` |
| Payout account hijack or name lookups | Bank details go only to Paystack; the server re-resolves the account and checks the confirmed name; per-user rate limits; only the last 4 digits are stored; changes are audit-logged; admins can pause (which deactivates the subaccount at Paystack) | `payout-actions.test.ts`, `db/rls.test.ts` |
| Trusting the Popup result | The Popup callback only triggers `/api/payments/verify`, which asks Paystack server-to-server | `verify-route.test.ts` |
| Fake "I've paid" claims (legacy link fallback) | Unguessable claim token (stored only as a SHA-256 hash); report sets `externally_reported`, which never counts as received | `gifts-route.test.ts`, `status.test.ts` |
| Private data exposure | Private notes, supporter emails, payment records and payment settings are not readable by anon or other users | `db/rls.test.ts` |
| Admin escalation | `admin_roles` writable only by the service role or SQL; every admin action calls `requireAdmin()` server-side | `db/rls.test.ts` |
| Secret leakage | Secrets only in `src/lib/env.ts` and server modules marked `server-only`; client bundles scanned for key names during the build check; `.env*` ignored by Git | manual build scan |
| Spam | Honeypot, minimum fill time, per-IP rate limits, link limits in notes, abuse reports | `validation.test.ts`, `gifts-route.test.ts` |
| Malicious uploads | Storage bucket limited to JPEG, PNG and WebP up to 2 MB; uploads only into the user's own folder; image URLs checked against the user's folder before saving | `db/rls.test.ts`, `validation.test.ts` |
| Open redirects | Payment links restricted to `paystack.com/pay/` and `paystack.shop/` (also a DB constraint); auth `next` is limited to same-site paths | `validation.test.ts`, `db/rls.test.ts` |
