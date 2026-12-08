"use server";

import { revalidatePath } from "next/cache";
import { ReturnReason } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getReturnWindowDays } from "@/lib/trial/config";

type Fail = { ok: false; code: string; message: string };

const ERROR_MAP: Record<string, { code: string; message: string }> = {
  NOT_FOUND: { code: "NOT_FOUND", message: "Order item not found" },
  NOT_OWNER: { code: "NOT_OWNER", message: "This item isn't on your order" },
  ORDER_NOT_CLOSED: {
    code: "ORDER_NOT_CLOSED",
    message: "Returns can only be requested for closed orders",
  },
  TRIAL_ITEM_NOT_RETURNABLE: {
    code: "TRIAL_ITEM_NOT_RETURNABLE",
    message: "Trial items can't be returned here. Use trial decisions.",
  },
  RETURN_WINDOW_EXPIRED: {
    code: "RETURN_WINDOW_EXPIRED",
    // Interpolated at module load; the value is read from the env var.
    message: `The ${getReturnWindowDays()}-day return window has passed`,
  },
  DUPLICATE_RETURN: {
    code: "DUPLICATE_RETURN",
    message: "A return is already open for this item",
  },
};

// ════════════════════════════════════════════════════════════════════════════
// requestReturn — customer requests a return for one order item.
// Only closed orders (DELIVERED/COMPLETED), non-trial items, within the
// configured window of completedAt (placedAt fallback), one active return/item.
// ════════════════════════════════════════════════════════════════════════════
export async function requestReturn(input: {
  orderItemId: string;
  reason: string;
  note?: string;
}): Promise<{ ok: true; returnId: string } | Fail> {
  // 1. Auth guard
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", message: "Please sign in" };

  // 2. Validate reason against the ReturnReason enum
  const validReasons = Object.values(ReturnReason) as string[];
  if (!validReasons.includes(input.reason)) {
    return {
      ok: false,
      code: "INVALID_REASON",
      message: "Invalid return reason",
    };
  }
  const reason = input.reason as ReturnReason;
  const note = (input.note ?? "").trim();

  try {
    // 3. Everything in one transaction
    const { returnId, orderId } = await prisma.$transaction(async (tx) => {
      const item = await tx.orderItem.findUnique({
        where: { id: input.orderItemId },
        include: {
          order: {
            select: {
              id: true,
              userId: true,
              status: true,
              placedAt: true,
              completedAt: true,
              type: true,
            },
          },
        },
      });
      if (!item) throw new Error("NOT_FOUND");
      if (item.order.userId !== user.id) throw new Error("NOT_OWNER");
      if (!["DELIVERED", "COMPLETED"].includes(item.order.status))
        throw new Error("ORDER_NOT_CLOSED");

      // Trial items are governed by trial decisions, never by this flow.
      if (item.isTrial) throw new Error("TRIAL_ITEM_NOT_RETURNABLE");

      // Window runs from completedAt; legacy orders (null) fall back to placedAt.
      const windowDays = getReturnWindowDays();
      const referenceDate = item.order.completedAt ?? item.order.placedAt;
      const ageDays =
        (Date.now() - new Date(referenceDate).getTime()) /
        (1000 * 60 * 60 * 24);
      if (ageDays > windowDays) throw new Error("RETURN_WINDOW_EXPIRED");

      // Dedupe: no new return while one is active (REJECTED is the only
      // terminal-reject status in ReturnStatus; there is no CANCELLED value).
      const existing = await tx.return.findFirst({
        where: {
          orderItemId: input.orderItemId,
          status: { notIn: ["REJECTED"] },
        },
        select: { id: true },
      });
      if (existing) throw new Error("DUPLICATE_RETURN");

      const created = await tx.return.create({
        data: {
          orderId: item.order.id,
          orderItemId: input.orderItemId,
          userId: user.id,
          reason,
          status: "REQUESTED",
          ...(note ? { reasonNote: note } : {}),
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: item.order.id,
          type: "RETURN_REQUESTED",
          actorId: user.id,
          payload: {
            returnId: created.id,
            orderItemId: input.orderItemId,
            reason,
          },
        },
      });

      return { returnId: created.id, orderId: item.order.id };
    });

    // 4. Success
    revalidatePath(`/orders/${orderId}`);
    revalidatePath("/orders");
    return { ok: true, returnId };
  } catch (e) {
    console.error("[REQUEST_RETURN_ERROR]", e);
    const known = e instanceof Error ? ERROR_MAP[e.message] : undefined;
    if (known) return { ok: false, ...known };
    return {
      ok: false,
      code: "CREATE_FAILED",
      message: "Could not create return request",
    };
  }
}
