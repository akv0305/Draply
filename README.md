# Draply

B2B2C fashion delivery platform. 30-minute delivery from local boutiques and stores, with trial-at-home (keep what fits, return the rest) as the core differentiator.

**Status:** Phase 2A complete (MVP demo loop fully functional). Phase 2B in planning.

**Documentation:** See `/docs/MASTERPLAN.md` for context, `/docs/ROADMAP.md` for what's next, `/docs/CHANGELOG.md` for history. Code conventions: `/docs/CONVENTIONS.md`. Schema reference: `/docs/SCHEMA.md`.

## Stack

Next.js 14 (App Router) · TypeScript strict · Tailwind · shadcn/ui · Prisma 7 · Supabase Postgres · Zod · react-hook-form · sonner

## Demo logins (OTP `123456`)

| Phone | Role | What they can do |
|---|---|---|
| `+919900000001` | Customer | Browse, cart, trial toggles, checkout, decisions, returns |
| `+919900000010` | Merchant (Trendz Boutique) | 4 stores, sub-order management |
| `+919900000011` | Merchant (Stitchcraft Hyderabad) | 4 stores, has real test orders |
| `+919900000099` | Admin | Platform-wide dashboard |

## Local setup

1. `pnpm install`
2. Copy `.env.local.example` → `.env.local` and fill in Supabase + Postgres values
3. `pnpm prisma db push` (or `db:reset` to reseed)
4. `pnpm db:seed`
5. `pnpm dev` → http://localhost:3000

## Env vars

See `/docs/MASTERPLAN.md` → "Env vars" table for the full list.

Trial & returns config (safe to edit per-environment):
- `NEXT_PUBLIC_TRIAL_DEPOSIT_PCT=10` — deposit % at checkout
- `NEXT_PUBLIC_TRIAL_MAX_ITEMS=5` — max trial items per cart
- `NEXT_PUBLIC_RETURN_WINDOW_DAYS=7` — days to request a return

## Shipped features (Phase 2A)

### Customer
- Home with leaf categories, trending stores, trending products
- Browse by category (`/c/[slug]`) and by store (`/s/[id]`)
- Product detail with variant picker
- Cart with per-item trial toggle
- Checkout with address picker and deposit math
- Place order with real Prisma transaction + inventory decrement
- Orders list and detail with audit trail
- Trial decisions (keep/return) with settlement calculation
- Returns flow (7-day window, non-trial items only)
- Address CRUD with 32-pincode Hyderabad coords table

### Merchant
- Dashboard with store list + recent sub-orders table
- Sub-order detail with pickup/drop OTPs
- Real Accept/Pack/Pickup actions with ownership guards

### Admin
- Read-only platform dashboard (users, merchants, stores, products, orders)
- Recent orders table with clickable Order ID
- Full order detail drill-down with audit trail

### Demo tooling
- Rider auto-progress simulator (5s poll) advances sub-orders through states
- Skeleton loaders on route transitions
- Toast notifications at bottom-center

## Architecture notes

- Server actions for all mutations (no API routes except what Next.js requires).
- Money in paise (Int).
- Optimistic lock on `InventoryLedger.version` during order placement.
- Every state change writes `OrderEvent` with actor + payload.
- Auth: Supabase synthetic-email magic-link (dev mode skips SMS, uses OTP `123456`).
- Deposit model (Model B): customer pays only deposit at checkout for trial items; remaining settled after keep/return decision.

## What's next

See `/docs/ROADMAP.md`. Headline items for Phase 2B:
- Razorpay (real money)
- Rider app with photo verification
- Real SMS OTP
- Admin config UI (replace env vars)
- Vercel deployment
