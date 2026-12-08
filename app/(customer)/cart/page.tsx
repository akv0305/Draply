import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getCartSummary } from "@/lib/cart/get-cart-summary";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import CartClient from "@/components/customer/cart-client";
import { getTrialDepositPct, getTrialMaxItems } from "@/lib/trial/config";
import { clearCart } from "@/app/(customer)/cart/actions";

export const dynamic = "force-dynamic";

// ── Thin void-returning wrapper so <form action> TypeScript is satisfied ───────
// React's form action type requires (formData: FormData) => void | Promise<void>
async function clearCartAction(): Promise<void> {
  "use server";
  await clearCart();
}

// ════════════════════════════════════════════════════════════════════════════
// Cart page — Server Component
// ════════════════════════════════════════════════════════════════════════════
export default async function CartPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/cart");

  const summary = await getCartSummary();

  // ── Empty state ───────────────────────────────────────────────────────────
  if (summary.lines.length === 0) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <span className="text-7xl">🛒</span>
        <h1 className="text-2xl font-bold text-zinc-900">
          Your cart is empty
        </h1>
        <p className="text-sm text-zinc-500">
          Add items from the store to get started.
        </p>
        <Link href="/">
          <Button>Start shopping</Button>
        </Link>
      </div>
    );
  }

  const hasMultipleStores = summary.storeIds.length > 1;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-bold text-zinc-900">Your cart</h1>
        <Badge variant="secondary">
          {summary.distinctCount}{" "}
          {summary.distinctCount === 1 ? "item" : "items"}
        </Badge>
      </div>

      {/* ── Multi-store warning ───────────────────────────────────────────── */}
      {hasMultipleStores && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ⚠️ Items from multiple stores — delivery fees may apply per store
        </div>
      )}

      {/* ── Lines + trial-aware totals (client: owns toggle state) ───────── */}
      <CartClient
        lines={summary.lines}
        depositPct={getTrialDepositPct()}
        maxTrialItems={getTrialMaxItems()}
        clearCartAction={clearCartAction}
      />
    </div>
  );
}
