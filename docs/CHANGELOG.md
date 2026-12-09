# Draply — Changelog

> **Convention:** Every prompt appends a new entry here with: date, commit hash, credits used, files touched, schema changes, deviations, test outcome. Newest at top.

## Phase 2B.2a — Role-based routing + simulator toggle (df3a7f7)

**Date:** 2026-12-09
- Login redirects by role (CUSTOMER /, MERCHANT /merchant, ADMIN /admin, RIDER /rider).
- Home page guards non-customer roles and redirects to their dashboard.
- Auto-progress simulator gated by NEXT_PUBLIC_DEMO_AUTO_PROGRESS (default "false").
- .env.local.example backfilled with NEXT_PUBLIC_RIDER_MAX_RADIUS_KM and NEXT_PUBLIC_DEMO_AUTO_PROGRESS.
**Schema changes:** none
**Credits used:** TBD (not visible at report time; fill in from the GenCode usage panel)

## Phase 2B.2c — Rider accept + pickup/drop OTP flow (df3a7f7)

**Date:** 2026-12-09
- Three new rider actions: acceptAssignment, confirmPickupWithOtp, confirmDeliveryWithOtp.
- Rider dashboard rewritten with state-driven UI (NEW → ACCEPTED → PICKED_UP → DELIVERED).
- Pickup OTP moved from rider dashboard to merchant sub-order page.
- Drop OTP surfaced on customer /orders/[id] when status = PICKED_UP.
- Rider.status transitions: AVAILABLE → ASSIGNED (on auto-assign) → EN_ROUTE_TO_STORE (on accept) → EN_ROUTE_TO_CUSTOMER (on pickup) → AVAILABLE (on delivery if no other active). Both enum values exist, so the BUSY fallback was not needed.
- On drop OTP: parent Order marked DELIVERED when all sub-orders delivered; completedAt set only for NORMAL orders (TRIAL completedAt still on settlement).
**Schema changes:** none
**Files:** /app/(auth)/login/page.tsx, /app/(customer)/page.tsx, /components/customer/order-progress-poller.tsx, /.env.local.example, /app/(rider)/actions.ts, /app/(rider)/rider/page.tsx, /components/rider/accept-assignment-button.tsx, /components/rider/pickup-otp-form.tsx, /components/rider/delivery-otp-form.tsx, /app/(merchant)/merchant/orders/[subOrderId]/page.tsx, /app/(customer)/orders/[id]/page.tsx
**Credits used:** TBD (not visible at report time; fill in from the GenCode usage panel)
**Deviations:**
- Entries are placed at the top of this file, per its "newest at top" convention (the prompt said append at the end).
- Used explicit `git add` paths instead of `git add -A` (MASTERPLAN rule).
- Pickup/drop OTP forms accept 4-6 digits (`^\d{4,6}$`); the DB comments say 4-digit, and the server does an exact string match against the stored OTP.
- Rider dashboard: the old "read-only" footer note was removed; the Delivered table is now "Recently delivered" and capped at the 5 most recent.
- Rider dashboard no longer selects `pickupOtp`/`dropOtp` at all (not just hidden), so the values never reach the rider's browser.
- In the ACCEPTED/PACKED state the Reject button stays visible next to the pickup form until pickup, consistent with the 2B.2b reject rule.
- Rider-side accept sets the rider to EN_ROUTE_TO_STORE even if the sub-order is still ACCEPTED (not yet packed); the rider then waits for the pickup OTP.
- The merchant pickup-OTP card is hidden unless sub-order status is PACKED (previously always shown).
- Not tested end-to-end against live data at the time of writing.
**Test outcome:** pending user testing

## Phase 2B.2b — Rider auto-assignment + reject (cb8b608)

**Date:** 2026-12-09
**Credits used:** 1007
**Schema changes:** + `RejectedAssignment` model (`@@unique([subOrderId, riderId])`, `@@index([subOrderId])`) with back-relations `SubOrder.rejectedAssignments` and `Rider.rejectedAssignments`. Additive; pushed via session-mode pooler.
- Added RejectedAssignment model (additive, schema push via session pooler).
- Haversine geo helper + env NEXT_PUBLIC_RIDER_MAX_RADIUS_KM (default 5 km).
- autoAssignRiderForSubOrder helper: candidate = AVAILABLE/ASSIGNED riders within radius, sorted by active assignment count then distance.
- Wired into merchant acceptSubOrder and auto-simulator tickOrderProgress.
- Rider reject flow with automatic re-assignment, excluding prior rejecters via RejectedAssignment.
- OrderEvent types added: RIDER_AUTO_ASSIGNED, RIDER_ASSIGNMENT_FAILED, RIDER_REJECTED, RIDER_REASSIGNED, RIDER_REASSIGNMENT_FAILED.
**Files:** /prisma/schema.prisma, /lib/geo/haversine.ts, /lib/assignment/auto-assign.ts, /app/(merchant)/actions.ts, /app/(customer)/orders/actions.ts, /app/(rider)/actions.ts, /app/(rider)/rider/page.tsx, /components/rider/reject-assignment-button.tsx
**Deviations:**
- Used explicit `git add` of paths instead of `git add -A` (MASTERPLAN rule); the stale `.env.local.example` state no longer applies, but the rule stands.
- Rider dashboard "Active" group now includes `ACCEPTED` sub-orders (previously PACKED/PICKED_UP only), because assignment happens at Accept and the rider must be able to decline before packing.
- Helper also exports `recordAutoAssignEvent` so merchant, simulator and reject paths write identical events; the helper itself still writes no events. A rider-reject re-assignment event carries `trigger: "RIDER_REJECT"`.
- Assignment failure in the merchant and simulator paths is wrapped in try/catch so it can never roll back the ACCEPTED transition.
- Simulator fallback: on ACCEPTED → PACKED, any sub-order without an Assignment retries auto-assign (covers orders accepted when no rider was in range).
- `SubOrder.riderId` (separate legacy field) is not written; all assignment goes through `Assignment` as specified.
- Rider reject returns `error` codes; human messages are mapped in the client component.
**Test outcome:** pending user testing

## Phase 2B — Prompt 1

**Date:** 2026-12-09
**Commit:** `3321caa`
**Credits used:** TBD (not visible at report time; fill in from the GenCode usage panel)
**Files:** /middleware.ts, /app/(rider)/layout.tsx, /app/(rider)/rider/page.tsx, /components/customer/trial-decisions.tsx, /docs/CHANGELOG.md, /docs/ROADMAP.md
**Schema changes:** none
**Git tags:** v0.1.0-mvp already existed on the remote (6c429ee); no tag action needed
**Deviations:**
- Assignment has no sub-order-level "delivered" timestamp on the sub-order itself, so the Delivered table's "Delivered at" column uses `Assignment.deliveredAt` (null shows "—"). Nothing writes it yet, so it will read "—" until the rider actions prompt.
- Assignments are ordered by `assignedAt desc` instead of `id desc` (ids are random cuids, so `id` order is meaningless).
- The rider "Delivered" group matches `DELIVERED` only; `SubOrderStatus` has no `COMPLETED` value.
- Rider layout resolves the user via `getCurrentUser()` (lib/auth) rather than copying the merchant layout's inline phone resolver; behaviour is identical.
- Middleware already protected routes by session only; role check lives in the rider layout (non-RIDER users are redirected to `/`).
- `/docs/CONVENTIONS.md` (10 lines) and `/docs/SCHEMA.md` (84 lines) pre-exist and were left untouched.
**Test outcome:** pending user testing

Summary: Rider app skeleton (read-only dashboard at /rider using Assignment table). Settlement button copy rewritten. Loose ends closed: CHANGELOG TBD filled, .env.local.example ticked off in ROADMAP, v0.1.0-mvp tag verified/created, /docs/ inventory reported.

## Phase 2A — Housekeeping

**Date:** 2026-12-09
**Commit:** `6ec308c`
**Credits used:** 598
**Files:** /docs/MASTERPLAN.md, /docs/CHANGELOG.md, /docs/ROADMAP.md, /.env.local.example, /README.md
**Schema changes:** none
**Git tag:** `v0.2.0-phase2a-complete` on previous commit `fe2bb32` (pushed to remote)
**Deviations:**
- README keeps the pointer to the existing `/docs/CONVENTIONS.md` and adds one to `/docs/SCHEMA.md`; both files already existed.
- `.env.local.example` had been deleted in the working tree since an earlier session; it is restored from the new template, so git records it as a modification of the committed file (15 insertions, 5 deletions).
- The order-lifecycle diagram in MASTERPLAN is reformatted as a code block; wording is unchanged.
- No build run (docs only); `tsc --noEmit` clean.

## Phase 2A — Feature prompts

| # | Date | Commit | Credits | Title | Schema changes |
|---|---|---|---|---|---|
| 1 | — | `f1b8fa7` | 1,216 | Browse pages (category + store) + home card links | none |
| 2 | — | `8912395` | 840 | Merchant Accept/Pack/Pickup actions + home shows leaf categories | none |
| 3 | — | `4d3ff36` | 440 | Address CRUD (list, add, delete, set default) | none |
| 3-fix | — | `aefdf5c` | — | Restore pnpm-lock.yaml | none |
| 4 | — | `08928d6` | 447 | Env check + pincode→coords table + admin order detail page | none |
| 5 | — | `9dbe9f6` | 321 | Customer returns flow (request + display) | none |
| 6 | — | `6578360` | 659 | Trial activation + checkout deposit + trial-aware placement | + `OrderItem.isTrial` |
| 7 | — | `9326b45` | 919 | Trial decisions + settlement + toaster position fix | + `Trial.closedAt`, `TrialItem.orderItemId`+FK+index, `OrderItem.trialItems` back-rel, `Order.completedAt` |
| 8 | — | `fe2bb32` | 633 | Return eligibility rules + order closure cleanup | none |

**Phase 2A totals:** 8 feature prompts + 1 lockfile restore. ~5,475 credits across prompts 1–8. Average 684 cr/prompt in GenCode.

## Phase 1 — MVP scaffold (summary)

Phase 1 was built in Genspark AI Developer (not GenCode). See git history for commits. Closed with tag `v0.1.0-mvp` at commit `6c429ee`.

**Scope shipped:**
- Next.js 14 App Router scaffold, Tailwind + shadcn/ui, 24 UI components
- Prisma schema: 21 models, 14 enums
- Seed data: 13 users, 2 merchants, 8 stores, 15 categories, 120 products, 1,237 variants
- Supabase synthetic-email magic-link auth with dev OTP `123456`
- Customer flow: home, PDP, cart, checkout with real Prisma transaction + inventory decrement, orders list, order detail
- Merchant dashboard with stub action buttons
- Admin read-only platform dashboard
- Demo: rider auto-progress simulator every 5 seconds, OrderEvent audit trail, skeleton loaders on route transitions
- Home page visual polish

**Phase 1 total spend:** ~7,272 credits (10,000 cr chunk).
