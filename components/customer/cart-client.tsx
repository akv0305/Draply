"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import CartLineRow from "@/components/customer/cart-line-row";
import { computeTrialTotals } from "@/lib/trial/config";
import type { CartLine } from "@/lib/cart/get-cart-summary";

const STORAGE_KEY = "draply_trial_selections";

function fmt(paise: number) {
  return "₹" + (paise / 100).toLocaleString("en-IN");
}

type Props = {
  lines: CartLine[]; // plain serialisable objects from the server page
  depositPct: number;
  maxTrialItems: number;
  clearCartAction: () => Promise<void>; // server action passed from the page
};

// Default selections: every eligible line is ON, up to the per-cart cap.
function buildDefaults(
  lines: CartLine[],
  maxTrialItems: number,
  existing: Record<string, boolean> = {}
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  let onCount = lines.filter(
    (l) => l.isTrialEligible && existing[l.cartItemId] === true
  ).length;
  for (const l of lines) {
    if (existing[l.cartItemId] !== undefined) {
      next[l.cartItemId] = l.isTrialEligible && existing[l.cartItemId]!;
    } else if (l.isTrialEligible && onCount < maxTrialItems) {
      next[l.cartItemId] = true;
      onCount += 1;
    } else {
      next[l.cartItemId] = false;
    }
  }
  return next;
}

// ════════════════════════════════════════════════════════════════════════════
// CartClient — owns trial-toggle state, renders lines + trial-aware totals.
// ════════════════════════════════════════════════════════════════════════════
export default function CartClient({
  lines,
  depositPct,
  maxTrialItems,
  clearCartAction,
}: Props) {
  const router = useRouter();
  const [isClearing, startClear] = useTransition();
  const [selections, setSelections] = useState<Record<string, boolean>>(() =>
    buildDefaults(lines, maxTrialItems)
  );

  // On mount: restore any earlier choice (e.g. returning from checkout).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const stored = JSON.parse(raw) as Record<string, boolean>;
      if (stored && typeof stored === "object") {
        setSelections(buildDefaults(lines, maxTrialItems, stored));
      }
    } catch {
      /* ignore corrupt storage */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When lines change (item added / removed), give new lines a default.
  useEffect(() => {
    setSelections((prev) => buildDefaults(lines, maxTrialItems, prev));
  }, [lines, maxTrialItems]);

  const isSelected = (l: CartLine) =>
    l.isTrialEligible && selections[l.cartItemId] === true;

  const selectedCount = lines.filter(isSelected).length;

  function handleToggle(line: CartLine, next: boolean) {
    if (next && !isSelected(line) && selectedCount >= maxTrialItems) {
      toast.error(`Maximum ${maxTrialItems} trial items per cart`);
      return;
    }
    setSelections((prev) => ({ ...prev, [line.cartItemId]: next }));
  }

  const totals = useMemo(
    () =>
      computeTrialTotals(
        lines.map((l) => ({
          pricePaise: l.pricePaise,
          qty: l.qty,
          isTrialSelected: selections[l.cartItemId] === true,
          isTrialEligible: l.isTrialEligible,
        })),
        depositPct
      ),
    [lines, selections, depositPct]
  );

  const trialOnly = useMemo(
    () =>
      computeTrialTotals(
        lines
          .filter((l) => l.isTrialEligible && selections[l.cartItemId] === true)
          .map((l) => ({
            pricePaise: l.pricePaise,
            qty: l.qty,
            isTrialSelected: true,
            isTrialEligible: true,
          })),
        depositPct
      ),
    [lines, selections, depositPct]
  );

  const itemsTotalPaise = lines.reduce((s, l) => s + l.lineTotalPaise, 0);
  const mrpTotalPaise = lines.reduce((s, l) => s + l.mrpPaise * l.qty, 0);
  const savingsPaise = Math.max(0, mrpTotalPaise - itemsTotalPaise);

  function persistSelections() {
    // Only effective trial lines are stored (ineligible are never true).
    const out: Record<string, boolean> = {};
    for (const l of lines) out[l.cartItemId] = isSelected(l);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch {
      /* storage unavailable — checkout falls back to non-trial */
    }
  }

  // Keep storage in sync so any route to /checkout sees the latest choice.
  useEffect(() => {
    persistSelections();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selections, lines]);

  function handleCheckout() {
    persistSelections();
    router.push("/checkout");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Cart lines */}
      <div className="space-y-3 lg:col-span-2">
        {lines.map((line) => (
          <CartLineRow
            key={line.cartItemId}
            line={line}
            isTrialEligible={line.isTrialEligible}
            isTrialSelected={isSelected(line)}
            onTrialToggle={(next) => handleToggle(line, next)}
          />
        ))}
      </div>

      {/* Order summary — sticky on desktop */}
      <div className="lg:col-span-1">
        <Card className="sticky top-20">
          <CardContent className="space-y-3 p-5">
            <h2 className="font-semibold text-zinc-900">Order summary</h2>
            <Separator />

            <div className="flex items-center justify-between text-sm">
              <span className="text-zinc-600">Items total</span>
              <span className="font-medium">{fmt(itemsTotalPaise)}</span>
            </div>

            {savingsPaise > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-emerald-600">You save</span>
                <span className="font-medium text-emerald-600">
                  − {fmt(savingsPaise)}
                </span>
              </div>
            )}

            {totals.hasAnyTrial && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-600">
                  Trial deposit ({depositPct}% of trial items)
                </span>
                <span className="font-medium">
                  {fmt(trialOnly.depositPaise)}
                </span>
              </div>
            )}

            {totals.hasAnyTrial && (
              <div className="flex items-start justify-between gap-3 text-sm italic text-zinc-500">
                <span>Pending liability (payable after trial decision)</span>
                <span className="shrink-0">
                  {fmt(totals.pendingLiabilityPaise)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-sm">
              <span className="text-zinc-600">Delivery</span>
              <span className="font-medium text-emerald-600">FREE</span>
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-900">Pay now</span>
              <span className="text-xl font-bold text-zinc-900">
                {fmt(totals.depositPaise)}
              </span>
            </div>

            {totals.hasAnyTrial && (
              <p className="text-xs text-zinc-500">
                You&apos;ll decide what to keep after delivery. Only kept items
                are charged the remaining amount. Trial window: 15 minutes.
              </p>
            )}

            <Button className="w-full" onClick={handleCheckout}>
              Proceed to Checkout
            </Button>

            <Button
              variant="ghost"
              size="sm"
              type="button"
              disabled={isClearing}
              onClick={() =>
                startClear(async () => {
                  await clearCartAction();
                  router.refresh();
                })
              }
              className="w-full text-zinc-400 hover:text-rose-500"
            >
              Clear cart
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
