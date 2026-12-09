"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  confirmTrialDecisions,
  closeTrialSettlement,
} from "@/app/(customer)/orders/trial-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Item = {
  orderItemId: string;
  productTitle: string;
  size: string;
  color: string;
  qty: number;
  unitPricePaise: number;
};

type Props = {
  orderId: string;
  depositPct: number;
  items: Item[];
  initialReturnItemIds: string[];
  isAlreadyConfirmed: boolean;
  settlementPaise: number;
  settlementType: "COLLECT" | "REFUND" | "NONE" | null;
  isSettled: boolean;
};

const fmt = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// Same formula as the server action (confirmTrialDecisions).
function computeSettlement(
  items: Item[],
  returnIds: Set<string>,
  depositPct: number
): { paise: number; type: "COLLECT" | "REFUND" | "NONE" } {
  let paise = 0;
  for (const it of items) {
    const lineTotal = it.unitPricePaise * it.qty;
    const deposit = Math.round((lineTotal * depositPct) / 100);
    if (returnIds.has(it.orderItemId)) paise -= deposit;
    else paise += lineTotal - deposit;
  }
  return {
    paise,
    type: paise > 0 ? "COLLECT" : paise < 0 ? "REFUND" : "NONE",
  };
}

export function TrialDecisions({
  orderId,
  depositPct,
  items,
  initialReturnItemIds,
  isAlreadyConfirmed,
  settlementPaise,
  settlementType,
  isSettled,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [returnItemIds, setReturnItemIds] = useState<Set<string>>(
    () => new Set(initialReturnItemIds)
  );

  function toggle(id: string, checked: boolean) {
    const next = new Set(returnItemIds);
    if (checked) next.add(id);
    else next.delete(id);
    setReturnItemIds(next);
  }

  // ── CASE C — settled ──────────────────────────────────────────────────────
  if (isSettled) {
    return (
      <Card className="space-y-1 border-green-200 bg-green-50 p-4">
        <p className="font-semibold text-green-900">
          ✓ Trial completed. Order closed.
        </p>
        <p className="text-xs text-green-800">
          Any further issues can be reported via Returns within the 7-day
          window.
        </p>
      </Card>
    );
  }

  // ── CASE B — confirmed, settlement pending ────────────────────────────────
  if (isAlreadyConfirmed) {
    const returned = items.filter((i) => returnItemIds.has(i.orderItemId));

    const handleSettle = () => {
      startTransition(async () => {
        const res = await closeTrialSettlement({ orderId });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success("Order closed");
        router.refresh();
      });
    };

    return (
      <Card className="space-y-3 border-indigo-200 bg-indigo-50 p-4">
        <p className="font-semibold text-indigo-950">
          Decisions confirmed. Settlement pending.
        </p>

        <p className="text-sm text-indigo-900">
          {returned.length > 0
            ? `Returning: ${returned.map((i) => i.productTitle).join(", ")}`
            : "No items returned — keeping everything"}
        </p>

        <p className="text-xl font-bold text-indigo-950">
          {settlementType === "COLLECT" &&
            `Amount to collect: ${fmt(settlementPaise)}`}
          {settlementType === "REFUND" &&
            `Refund due: ${fmt(-settlementPaise)}`}
          {(settlementType === "NONE" || settlementType === null) &&
            "No settlement needed"}
        </p>

        {returned.length > 0 && (
          <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-700">
            ⓘ Rider will verify and photograph returned items on pickup. Refund
            will be processed after verification.
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          In production, your delivery rider will confirm this on their device
          after collecting any payment or returned items. For this demo, click
          below to complete the order.
        </p>

        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={handleSettle}
        >
          {isPending ? "Closing…" : "Complete order (rider will confirm in app)"}
        </Button>
      </Card>
    );
  }

  // ── CASE A — not yet confirmed ────────────────────────────────────────────
  const live = computeSettlement(items, returnItemIds, depositPct);
  const returnedCount = returnItemIds.size;
  const keptCount = items.length - returnedCount;
  const liveLabel =
    live.type === "COLLECT"
      ? "to collect"
      : live.type === "REFUND"
      ? "refund due"
      : "nothing";

  function handleConfirm() {
    startTransition(async () => {
      const res = await confirmTrialDecisions({
        orderId,
        returnItemIds: Array.from(returnItemIds),
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Decisions confirmed");
      router.refresh();
    });
  }

  return (
    <Card className="space-y-3 p-4">
      <p className="font-semibold">Trial decisions</p>
      <p className="text-xs text-muted-foreground">
        Tick items you want to return. Unticked items will be kept.
      </p>

      <div>
        {items.map((item) => (
          <label
            key={item.orderItemId}
            className="flex items-start gap-3 border-b py-2 last:border-0"
          >
            <input
              type="checkbox"
              checked={returnItemIds.has(item.orderItemId)}
              onChange={(e) => toggle(item.orderItemId, e.target.checked)}
              disabled={isPending}
              className="mt-1 accent-rose-600"
            />
            <div className="flex-1">
              <div className="text-sm font-medium">
                {item.productTitle}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  — Return this item
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                {item.size} · {item.color} · Qty {item.qty}
              </div>
              <div className="text-xs text-muted-foreground">
                Price: {fmt(item.unitPricePaise * item.qty)}
              </div>
            </div>
          </label>
        ))}
      </div>

      <div className="space-y-0.5 text-xs text-muted-foreground">
        <p>If you confirm now:</p>
        <p>
          Items kept: {keptCount} · Items returned: {returnedCount}
        </p>
        <p>
          Estimated settlement: {fmt(Math.abs(live.paise))} ({liveLabel})
        </p>
      </div>

      <Button
        type="button"
        className="w-full"
        disabled={isPending}
        onClick={handleConfirm}
      >
        {isPending ? "Confirming…" : "Confirm decisions"}
      </Button>
    </Card>
  );
}
