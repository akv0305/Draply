# Draply — Roadmap

> **Convention:** Every prompt that completes a task ticks it off here (or moves it between sections). Reorder priorities freely; this file is the shared queue.

## Phase 2B — Next chunk (planned)

Status legend: ⚪ not started · 🔵 in progress · ✅ done · 🟡 blocked

### Payments & settlement
- ⚪ Razorpay integration — real UPI auth + capture
- ⚪ Razorpay refunds — trial-returned items, full-return cases
- ⚪ Razorpay deposit model — partial capture at checkout, remaining at settlement
- ⚪ COD settlement UI — rider marks cash collected

### Rider domain
- 🔵 Rider app skeleton — dashboard with accept / reject / OTP actions shipped; photo verification pending (Phase 2B.2d)
- ✅ Rider explicit Accept flow — Phase 2B.2c
- ✅ Pickup OTP verification by rider — Phase 2B.2c
- ✅ Drop OTP verification by rider — Phase 2B.2c
- ✅ Role-based login routing — Phase 2B.2a
- ✅ Simulator env toggle — Phase 2B.2a
- ✅ Rider auto-assignment on merchant accept (geo + round-robin) — Phase 2B.2b
- ✅ Rider reject with auto re-assignment — Phase 2B.2b
- ⚪ Rider reassignment timeout / broadcast / Supabase Realtime — deferred (out of scope in 2B.2b)
- ⚪ Rider settlement confirmation — replaces customer-side "Confirm settlement (rider stub)" button

### Phase 2B.2d — next up
- ⚪ Supabase Storage bucket setup — private bucket + upload helper for rider photos
- ⚪ Rider return photo verification — upload photo at delivery and at return pickup (moved here from Rider domain)

### Auth production-ization
- ⚪ Real SMS OTP via Twilio or MSG91
- ⚪ Remove synthetic-email dev bridge from production path (keep dev-mode conditional)
- ⚪ Phone verification throttling / rate limits

### Admin config UI
- ⚪ Replace env var `NEXT_PUBLIC_TRIAL_DEPOSIT_PCT` with admin UI
- ⚪ Replace env var `NEXT_PUBLIC_TRIAL_MAX_ITEMS` with admin UI
- ⚪ Replace env var `NEXT_PUBLIC_RETURN_WINDOW_DAYS` with admin UI
- ⚪ Per-category return window override
- ⚪ Per-category trial eligibility override
- ⚪ Admin commission rate editor (Merchant.commissionBps)

### Merchant features
- ⚪ Merchant return approval UI — approve/reject pending returns from dashboard
- ⚪ Merchant trial settlement acknowledgement — merchant confirms their side of settlement
- ⚪ Merchant refund trigger — approve refund amount for returned items
- ⚪ Store status toggle (ONLINE/OFFLINE/PAUSED) from dashboard
- ⚪ Store operating hours editor

### Customer polish
- ⚪ Customer profile page `/account` — name/email edit, address count, order count
- ⚪ Reorder button on past order — duplicates past cart in one click
- ⚪ Order tracking page with sub-order progress timeline
- ⚪ Save for later (secondary cart)
- ⚪ Wishlist

### Platform & infra
- ⚪ PWA manifest + service worker + install prompt
- ⚪ Image upload for products (Supabase Storage)
- ⚪ Replace emoji placeholders with real product images
- ⚪ Vercel deployment with env management
- ⚪ Production seed cleanup (remove dev test orders, keep demo products)
- ⚪ Prisma migrations proper (currently using `db push` — move to `migrate dev`)
- ⚪ CI/CD pipeline (GitHub Actions for tsc + build on PR)

### Demo & delight
- ⚪ Admin returns table showing all returns across platform
- ⚪ Admin pending-trial-settlements table
- ⚪ Trial timer enforcement — real 15-min countdown, auto-default on expiry
- ⚪ Tune auto-simulator poll from 5s to 15s for calmer demo
- ✅ Settlement button label rewrite — done in this prompt

### Known bugs / tech debt
- ✅ Restore `.env.local.example` — _(if this prompt doesn't handle it)_ — done in commit 6ec308c
- ⚪ "Return window from delivery" copy historically wrong — now fixed, but double-check all return copy consistent
- ⚪ Backward-compat fallback: legacy orders use placedAt when completedAt is null — valid for now, backfill before production seed cleanup
- ⚪ Trial 15-min label is cosmetic; real timer deferred
- ⚪ 32-pincode table covers Hyderabad only — expand when expanding cities

## Open decisions (locked at Phase 2A end; revisit in Phase 2B)

1. **Trial-kept items — ever returnable?** Currently NO (D2). Consider admin override toggle in Phase 2B.
2. **Deposit %** — currently flat 10% across all products. Consider per-category differentiation.
3. **Return window** — currently flat 7 days. Consider per-category override.
4. **Max trial items** — currently flat 5. Consider by customer-tier or by total cart value.
5. **Rider photo verification** — required for every return? Or only above a value threshold?
6. **Settlement failure path** — what if customer refuses to pay the remaining at doorstep? Currently no flow for this.
7. **Partial trial decisions** — currently stage-locally with single "Confirm all" button. Consider per-item instant-commit for better abandonment recovery.

## Operating conventions (read with MASTERPLAN.md)

Every prompt that touches code or data must:

1. Read `MASTERPLAN.md`, this file, and `CHANGELOG.md` first.
2. After the work: append a Changelog entry with commit hash + credits + schema diff if any.
3. Update this Roadmap: tick off (✅) completed items, change status marker, or move items between sections.
4. If new tech debt emerges during the work, add it under "Known bugs / tech debt" in this file.
5. If a scope decision came up that wasn't in MASTERPLAN, record it in MASTERPLAN under "Locked decisions" or here under "Open decisions."
