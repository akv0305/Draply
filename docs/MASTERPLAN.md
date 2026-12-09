# Draply — Master Plan

> **Purpose:** Single source of truth for project state. Every prompt starts by reading this file plus ROADMAP.md and CHANGELOG.md.

## Project overview

**Draply** — B2B2C fashion delivery platform. 30-minute delivery from local boutiques and stores, with trial-at-home (keep what fits, return the rest) as a differentiator.

**Repo:** https://github.com/akv0305/Draply
**Stack:** Next.js 14 (App Router) · TypeScript strict · Tailwind · shadcn/ui · Prisma 7 · Supabase Postgres · Zod · react-hook-form · sonner · Zustand (planned) · TanStack Query (planned) · Leaflet (planned for Phase 2B)
**Auth:** Supabase synthetic-email magic-link flow with dev OTP `123456`. Real SMS via Twilio/MSG91 deferred to Phase 2B.
**Money:** All amounts stored in paise (Int). Formatted client-side with `toLocaleString("en-IN")`.

## Current phase

**Phase 2A — COMPLETE** as of commit `fe2bb32` on 2026-12-09.
Next: **Phase 2A Housekeeping** (this prompt), then **Phase 2B** (real integrations, deploy).

## Dev logins (all use OTP `123456`)

| Phone | Role | What they can do |
|---|---|---|
| `+919900000001` | Customer | Browse, cart, trial toggle, checkout, order detail, trial decisions, returns |
| `+919900000010` | Merchant (Trendz Boutique, 4 stores) | Dashboard, sub-order detail, Accept/Pack/Pickup actions |
| `+919900000011` | Merchant (Stitchcraft Hyderabad, 4 stores) | Same as above, has real test order history |
| `+919900000099` | Admin | Read-only platform dashboard, order detail drill-down |

## Env vars (all `NEXT_PUBLIC_*` + Supabase keys + DB urls)

| Var | Purpose | Default if unset |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | required |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key | required |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin API access | required for dev auth bridge |
| `DATABASE_URL` | Prisma pooler URL (port 6543) | required |
| `DIRECT_URL` | Prisma direct URL (port 5432) | required for migrations |
| `NEXT_PUBLIC_DEV_FIXED_OTP` | Dev OTP shortcut | `123456` |
| `NEXT_PUBLIC_TRIAL_DEPOSIT_PCT` | Deposit % at checkout for trial items | 10 |
| `NEXT_PUBLIC_TRIAL_MAX_ITEMS` | Max trial items per cart | 5 |
| `NEXT_PUBLIC_RETURN_WINDOW_DAYS` | Days after completion to request return | 7 |
| `NEXT_PUBLIC_RIDER_MAX_RADIUS_KM` | Max store→rider distance for auto-assignment | 5 |
| `NEXT_PUBLIC_DEMO_AUTO_PROGRESS` | Enables the order auto-progress simulator (dev only) | `false` |

## Core business model (locked decisions)

### Order lifecycle

```
PLACED → PAID → STORE_NOTIFIED → ACCEPTED → PACKED → PICKED_UP → DELIVERED
                                                                     │
                          ┌──────────────────────────────────────────┴───────────────┐
                    (if type=TRIAL)                                            (if type=NORMAL)
                          │                                                          │
              Trial decisions → settlement → COMPLETED                  completedAt set at delivery
              (completedAt set at settlement)
```

- `SubOrder.status` flows: `PENDING → ACCEPTED → PACKED → PICKED_UP → DELIVERED`.
- Parent `Order.status → DELIVERED` when all sub-orders DELIVERED.
- For non-trial orders: `completedAt = now()` is set at DELIVERED.
- For trial orders: order stays DELIVERED until customer confirms trial decisions AND settlement is completed; then status → COMPLETED and `completedAt` is set.
- Every state change writes an `OrderEvent` row with `actorId`, `type`, `payload`.

### Trial-at-home (Model B — deposit-based)

- Per-item trial toggle on cart, default ON for `Product.isTrialEligible`.
- Toggle disabled on non-eligible items (e.g., innerwear).
- Mixed carts allowed. `Order.type = "TRIAL"` if any item is trial.
- At checkout:
  - Deposit = `NEXT_PUBLIC_TRIAL_DEPOSIT_PCT` % of trial items + 100% of non-trial items.
  - Pending liability (90% of trial items) computed on-the-fly, not stored.
  - Only deposit is charged (via UPI or COD).
- At delivery, customer makes keep/return decisions per trial item.
- Settlement calculated: `+remaining liability for kept items, −deposit refund for returned items`.
- "Confirm settlement" (rider stub) closes the trial and moves order to COMPLETED.

### Returns (non-trial items only)

- Return button appears only when order is "closed" (completedAt set).
- For non-trial items only. Trial items — whether kept or returned — are never returnable via this flow (D2 locked).
- Window: `NEXT_PUBLIC_RETURN_WINDOW_DAYS` days from `completedAt` (fallback to `placedAt` for legacy orders).
- One return per item (no duplicate active returns).

### Merchant scope

- Merchants identified via `Merchant.ownerId = currentUser.id`.
- Can view all sub-orders across their stores.
- Can transition status: PENDING → ACCEPTED → PACKED → PICKED_UP.
- Terminal transition (PICKED_UP → DELIVERED) happens via the auto-simulator in demo mode.
- Ownership guarded at server-action level (merchant A cannot touch merchant B's sub-orders).

### Admin scope

- `User.role === "ADMIN"`. Single seeded admin: `+919900000099`.
- Read-only platform dashboard: stats, recent orders, merchants, stores.
- Clickable order drill-down with full detail + audit trail.

### Pincode → coords

- `/lib/addresses/pincode-coords.ts` holds 32 Hyderabad pincodes → approximate centroids.
- Fallback: Hyderabad GPO (17.3850, 78.4867).
- Written at address creation; used for future delivery radius math in Phase 2B.

### Rider photo verification (Phase 2B)

- On returned trial items, rider must photograph the item at pickup.
- Rider verifies item is the same one, intact.
- Only then is the return accepted.
- Currently represented as a label only; no rider app or Supabase Storage yet.

### Rider assignment (locked in Phase 2B.2b)

- Rejections live in a separate `RejectedAssignment` table (additive; unique per sub-order + rider).
- Trigger: merchant Accept and the auto-simulator's ACCEPTED transition. The simulator also retries on ACCEPTED → PACKED for any sub-order still without an Assignment.
- Reject is allowed until the sub-order is picked up (`assignment.pickedAt IS NULL`, sub-order status ACCEPTED or PACKED).
- Candidate pool: AVAILABLE + ASSIGNED riders with known coordinates within `NEXT_PUBLIC_RIDER_MAX_RADIUS_KM` of the store (default 5 km), excluding riders who already rejected that sub-order.
- Tiebreak: fewest active assignments (`deliveredAt IS NULL`), then nearest, then `riderId` ascending (deterministic).
- Assignment failure never blocks the merchant's Accept or the simulator; it is recorded as a `RIDER_ASSIGNMENT_FAILED` event.
- Events: `RIDER_AUTO_ASSIGNED`, `RIDER_ASSIGNMENT_FAILED`, `RIDER_REJECTED`, `RIDER_REASSIGNED`, `RIDER_REASSIGNMENT_FAILED`.

### Rider pickup / delivery (locked in Phase 2B.2c)

- Pickup OTP: visible to the merchant on the sub-order page only (while status is PACKED); the rider types it in. It is never sent to the rider's browser.
- Drop OTP: visible to the customer on `/orders/[id]` (while the sub-order is PICKED_UP); the rider types it in. It is never sent to the rider's browser.
- Rider accept is explicit (sets `Assignment.acceptedAt`); reject is allowed only before `pickedAt` is set.
- Rider status transitions: AVAILABLE → ASSIGNED (auto-assign) → EN_ROUTE_TO_STORE (accept) → EN_ROUTE_TO_CUSTOMER (pickup) → AVAILABLE (delivery, if no other active assignment). Falls back to BUSY only if the enum lacks these values (it currently has them).
- On the last sub-order's drop OTP the parent Order becomes DELIVERED; `completedAt` is set only for NORMAL orders (TRIAL still closes on settlement).
- Auto-progress simulator is disabled by default via `NEXT_PUBLIC_DEMO_AUTO_PROGRESS` (set to "true" to enable); dev-only tool.
- Logged-in non-customers are redirected from `/` to their role dashboard; login routes by role.

## Architecture rules

1. **Server actions, not API routes**, for all mutations.
2. **Prisma `$transaction`** for multi-row writes; optimistic locking on `InventoryLedger.version` for stock decrements.
3. **Every state change writes `OrderEvent`** with actor + payload for audit.
4. **Schema changes are additive only** where possible. All Phase 2A schema additions were nullable or defaulted.
5. **Config lives in env vars** until an admin config UI exists (Phase 2B).
6. **Payment is stubbed.** UPI → `AUTHORIZED`, COD → `INITIATED`. No real money moves until Razorpay integration in Phase 2B.

## Operating rules for AI-assisted development

### Every prompt must

1. **Start by reading `MASTERPLAN.md`, `ROADMAP.md`, and `CHANGELOG.md`** for context.
2. **Quote relevant schema fields** from `prisma/schema.prisma` before using them.
3. **Fail-fast on tsc and build** — STOP and report without pushing.
4. **Stage explicit file paths**, never `git add -A` (avoids staging stale unrelated changes).
5. **End by updating CHANGELOG.md** with: commit hash, cost (credits), files touched, schema changes (if any), deviations.
6. **Update ROADMAP.md** — tick off completed items, move items between sections if scope shifted.
7. **Push only on green** (both tsc and build clean).

### Allowed schema changes

- Additive only (new nullable fields, new tables, new indexes, new enums or enum values).
- No destructive changes (drop column, drop table, rename, non-nullable additions without default).
- Any schema change must be flagged in the prompt's report (section G) with the exact diff.
- Prisma `db push` via session-mode pooler (port 5432) if DIRECT_URL unreachable from sandbox.

### Model selection

- **Default: Sonnet (GenCode UI calls it "Sonnet 5.5").**
- Escalate to a stronger model only if Sonnet fails twice on the same scope.
- AI Developer tool (Phase 1 and early Phase 2A) is deprecated for now; GenCode is primary.

### Credit discipline

- Maintain buffer of ≥ 1,000 credits.
- Bundle small fixes into next feature prompt rather than running standalone.
- Manual work (SQL, README edits, GitHub web commits, git tags, env file edits) stays free — not GenCode-worthy.
- Monthly credit chunk is 10,000; unused credits expire at chunk end.

## Change control

If a scope decision is contested mid-session, lock it in this file under "Locked decisions" (or in ROADMAP under "Open decisions" if deferred). Never silently change a locked decision.
