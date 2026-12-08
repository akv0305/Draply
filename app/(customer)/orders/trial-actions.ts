"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getTrialDepositPct } from "@/lib/trial/config";

type Fail = { ok: false; code: string; message: string };

const ERROR_MAP: Record<string, { code: string; message: string }> = {
  NOT_FOUND: { code: "NOT_FOUND", message: "Order not found" },
  NOT_TRIAL_ORDER: {
    code: "NOT_TRIAL_ORDER",
    message: "This is not a trial order",
  },
  NOT_DELIVERED: {
    code: "NOT_DELIVERED",
    message: "Trial decisions can only be made on delivered orders",
  },
  ALREADY_CLOSED: {
    code: "ALREADY_CLOSED",
    message: "This trial is already closed",
  },
  ALREADY_CONFIRMED: {
    code: "ALREADY_CONFIRMED",
    message: "Decisions were already confirmed for this order",
  },
  NO_TRIAL_ITEMS: {
    code: "NO_TRIAL_ITEMS",
    message: "This order has no trial items",
  },
  INVALID_ITEMS: {
    code: "INVALID_ITEMS",
    message: "One or more items are not trial items on this order",
  },
  NO_TRIAL: { code: "NO_TRIAL", message: "No trial found for this order" },
  DECISIONS_NOT_CONFIRMED: {
    code: "DECISIONS_NOT_CONFIRMED",
    message: "Please confirm your keep/return decisions first",
  },
};

function mapError(e: unknown, fallback: { code: string; message: string }): Fail {
  const known = e instanceof Error ? ERROR_MAP[e.message] : undefined;
  const r = known ?? fallback;
  return { ok: false, code: r.code, message: r.message };
}

// ════════════════════════════════════════════════════════════════════════════
// confirmTrialDecisions
// Commits ALL keep/return decisions for a delivered TRIAL order in one tx.
// Settlement (signed): kept item => collect the remaining (100 - pct)%;
// returned item => refund the deposit already paid on that item.
// ════════════════════════════════════════════════════════════════════════════
export async function confirmTrialDecisions(input: {
  orderId: string;
  returnItemIds: string[];
}): Promise<
  | {
      ok: true;
      trialId: string;
      settlementPaise: number;
      settlementType: "COLLECT" | "REFUND" | "NONE";
    }
  | Fail
> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", message: "Please sign in" };

  try {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: input.orderId, userId: user.id },
        include: {
          items: {
            select: {
              id: true,
              variantId: true,
              isTrial: true,
              unitPricePaise: true,
              qty: true,
            },
          },
          trial: { include: { items: { select: { id: true } } } },
        },
      });

      if (!order) throw new Error("NOT_FOUND");
      if (order.type !== "TRIAL") throw new Error("NOT_TRIAL_ORDER");
      if (order.status !== "DELIVERED") throw new Error("NOT_DELIVERED");
      if (order.trial?.closedAt) throw new Error("ALREADY_CLOSED");
      if (order.trial && order.trial.items.length > 0)
        throw new Error("ALREADY_CONFIRMED");

      const trialItems = order.items.filter((i) => i.isTrial);
      if (trialItems.length === 0) throw new Error("NO_TRIAL_ITEMS");

      const returnSet = new Set(input.returnItemIds);
      const trialIds = new Set(trialItems.map((i) => i.id));
      for (const id of Array.from(returnSet)) {
        if (!trialIds.has(id)) throw new Error("INVALID_ITEMS");
      }

      // ── Settlement (integer paise, per-line rounding like computeTrialTotals)
      const depositPct = getTrialDepositPct();
      let settlementPaise = 0;
      for (const item of trialItems) {
        const lineTotal = item.unitPricePaise * item.qty;
        const depositForLine = Math.round((lineTotal * depositPct) / 100);
        const remainingForLine = lineTotal - depositForLine;
        if (returnSet.has(item.id)) settlementPaise -= depositForLine;
        else settlementPaise += remainingForLine;
      }
      const settlementType: "COLLECT" | "REFUND" | "NONE" =
        settlementPaise > 0 ? "COLLECT" : settlementPaise < 0 ? "REFUND" : "NONE";

      const now = new Date();

      // ── Trial row (create if the order has none yet) ─────────────────────
      const trial =
        order.trial ??
        (await tx.trial.create({
          data: {
            orderId: order.id,
            startedAt: now,
            depositPaise: order.totalPaise,
          },
        }));

      await tx.trial.update({
        where: { id: trial.id },
        data: { decisionAt: now },
      });

      // ── One TrialItem per trial order item (KEPT or RETURNED, never PENDING)
      await tx.trialItem.createMany({
        data: trialItems.map((item) => ({
          trialId: trial.id,
          orderItemId: item.id,
          variantId: item.variantId,
          decision: returnSet.has(item.id)
            ? ("RETURNED" as const)
            : ("KEPT" as const),
          decidedAt: now,
        })),
      });

      // ── Mirror decision onto OrderItem.isTrialKept ───────────────────────
      const returnedIds = trialItems
        .filter((i) => returnSet.has(i.id))
        .map((i) => i.id);
      const keptIds = trialItems
        .filter((i) => !returnSet.has(i.id))
        .map((i) => i.id);
      if (keptIds.length > 0) {
        await tx.orderItem.updateMany({
          where: { id: { in: keptIds } },
          data: { isTrialKept: true },
        });
      }
      if (returnedIds.length > 0) {
        await tx.orderItem.updateMany({
          where: { id: { in: returnedIds } },
          data: { isTrialKept: false },
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "TRIAL_DECISIONS_CONFIRMED",
          actorId: user.id,
          payload: {
            trialId: trial.id,
            keptCount: keptIds.length,
            returnedCount: returnedIds.length,
            settlementPaise,
            settlementType,
          },
        },
      });

      return {
        orderId: order.id,
        trialId: trial.id,
        settlementPaise,
        settlementType,
      };
    });

    revalidatePath(`/orders/${result.orderId}`);
    revalidatePath("/orders");
    return {
      ok: true,
      trialId: result.trialId,
      settlementPaise: result.settlementPaise,
      settlementType: result.settlementType,
    };
  } catch (e) {
    console.error("[CONFIRM_TRIAL_DECISIONS_ERROR]", e);
    return mapError(e, {
      code: "CONFIRM_FAILED",
      message: "Could not confirm your decisions",
    });
  }
}

// ════════════════════════════════════════════════════════════════════════════
// closeTrialSettlement
// Stub for the rider confirming payment / pickup: closes the trial and moves
// the order to COMPLETED. Requires decisions to be confirmed first.
// ════════════════════════════════════════════════════════════════════════════
export async function closeTrialSettlement(input: {
  orderId: string;
}): Promise<{ ok: true } | Fail> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", message: "Please sign in" };

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: input.orderId, userId: user.id },
        include: { trial: { include: { items: { select: { id: true } } } } },
      });

      if (!order) throw new Error("NOT_FOUND");
      if (!order.trial) throw new Error("NO_TRIAL");
      if (order.trial.closedAt) throw new Error("ALREADY_CLOSED");
      if (order.trial.items.length === 0)
        throw new Error("DECISIONS_NOT_CONFIRMED");

      const closedAt = new Date();

      await tx.trial.update({
        where: { id: order.trial.id },
        data: { closedAt },
      });
      await tx.order.update({
        where: { id: order.id },
        data: { status: "COMPLETED", completedAt: closedAt },
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "TRIAL_SETTLED",
          actorId: user.id,
          payload: {
            trialId: order.trial.id,
            closedAt: closedAt.toISOString(),
          },
        },
      });

      return order.id;
    });

    revalidatePath(`/orders/${orderId}`);
    revalidatePath("/orders");
    return { ok: true };
  } catch (e) {
    console.error("[CLOSE_TRIAL_SETTLEMENT_ERROR]", e);
    return mapError(e, {
      code: "SETTLE_FAILED",
      message: "Could not close the trial",
    });
  }
}
