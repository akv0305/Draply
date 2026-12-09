"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/current-user";
import { autoAssignRiderForSubOrder } from "@/lib/assignment/auto-assign";

// ════════════════════════════════════════════════════════════════════════════
// rejectAssignment — a rider declines an assignment before pickup.
// The rider is recorded in RejectedAssignment so they are never offered the
// same sub-order again, and the helper immediately looks for a replacement.
// Error codes are returned as `error`; the client maps them to messages.
// ════════════════════════════════════════════════════════════════════════════
export async function rejectAssignment(
  assignmentId: string,
  reason?: string
): Promise<
  | { ok: true; reassigned: boolean; newRiderId?: string }
  | { ok: false; error: string }
> {
  // 1. Auth
  const user = await getCurrentUser();
  if (!user || user.role !== "RIDER") return { ok: false, error: "NOT_RIDER" };

  const rider = await prisma.rider.findFirst({ where: { userId: user.id } });
  if (!rider) return { ok: false, error: "NOT_RIDER" };

  const cleanReason = (reason ?? "").trim().slice(0, 200) || null;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // a. Load assignment + sub-order
      const assignment = await tx.assignment.findUnique({
        where: { id: assignmentId },
        include: {
          subOrder: { select: { id: true, status: true, orderId: true } },
        },
      });
      if (!assignment) throw new Error("NOT_FOUND");

      // b. Ownership
      if (assignment.riderId !== rider.id) throw new Error("NOT_OWNER");

      // c. Only before pickup
      if (
        !["ACCEPTED", "PACKED"].includes(assignment.subOrder.status) ||
        assignment.pickedAt !== null
      ) {
        throw new Error("CANNOT_REJECT");
      }

      const subOrderId = assignment.subOrder.id;
      const orderId = assignment.subOrder.orderId;

      // d. Record the rejection (idempotent on the composite unique)
      await tx.rejectedAssignment.upsert({
        where: { subOrderId_riderId: { subOrderId, riderId: rider.id } },
        create: { subOrderId, riderId: rider.id, reason: cleanReason },
        update: { reason: cleanReason },
      });

      // e. Remove the assignment
      await tx.assignment.delete({ where: { id: assignment.id } });

      // f. Free the rider if they have nothing else in flight
      const stillActive = await tx.assignment.count({
        where: { riderId: rider.id, deliveredAt: null },
      });
      if (stillActive === 0) {
        await tx.rider.update({
          where: { id: rider.id },
          data: { status: "AVAILABLE" },
        });
      }

      // g. Look for a replacement (this rider is now excluded)
      const reassign = await autoAssignRiderForSubOrder(tx, subOrderId);

      // h. Audit: the rejection
      await tx.orderEvent.create({
        data: {
          orderId,
          type: "RIDER_REJECTED",
          actorId: user.id,
          payload: {
            riderId: rider.id,
            reason: cleanReason,
            assignmentId: assignment.id,
          },
        },
      });

      // i. Audit: the outcome of the re-assignment
      if (reassign.ok) {
        await tx.orderEvent.create({
          data: {
            orderId,
            type: "RIDER_REASSIGNED",
            actorId: user.id,
            payload: {
              riderId: reassign.riderId,
              assignmentId: reassign.assignmentId,
              distanceKm: reassign.distanceKm,
              previousRiderId: rider.id,
              trigger: "RIDER_REJECT",
            },
          },
        });
        return { reassigned: true, newRiderId: reassign.riderId };
      }
      await tx.orderEvent.create({
        data: {
          orderId,
          type: "RIDER_REASSIGNMENT_FAILED",
          actorId: user.id,
          payload: {
            reason: reassign.reason,
            previousRiderId: rider.id,
            trigger: "RIDER_REJECT",
          },
        },
      });
      return { reassigned: false, newRiderId: undefined };
    });

    revalidatePath("/rider");
    revalidatePath("/merchant");
    revalidatePath("/admin");

    return {
      ok: true,
      reassigned: result.reassigned,
      ...(result.newRiderId ? { newRiderId: result.newRiderId } : {}),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "NOT_FOUND" || msg === "NOT_OWNER" || msg === "CANNOT_REJECT")
      return { ok: false, error: msg };
    console.error("[REJECT_ASSIGNMENT_ERROR]", e);
    return { ok: false, error: "REJECT_FAILED" };
  }
}

// ════════════════════════════════════════════════════════════════════════════
// Shared helpers for the accept / pickup / delivery actions
// ════════════════════════════════════════════════════════════════════════════
const KNOWN_ERRORS = new Set([
  "NOT_RIDER",
  "NOT_FOUND",
  "NOT_OWNER",
  "ALREADY_ACCEPTED",
  "NOT_ACCEPTED",
  "INVALID_STATE",
  "INVALID_OTP",
]);

async function getRiderForCurrentUser() {
  const user = await getCurrentUser();
  if (!user || user.role !== "RIDER") return null;
  const rider = await prisma.rider.findFirst({ where: { userId: user.id } });
  if (!rider) return null;
  return { user, rider };
}

function revalidateRiderPaths(orderId: string) {
  revalidatePath("/rider");
  revalidatePath("/merchant");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/admin");
}

function toFailure(e: unknown, tag: string, fallback: string) {
  const msg = e instanceof Error ? e.message : "";
  if (KNOWN_ERRORS.has(msg)) return { ok: false as const, error: msg };
  console.error(tag, e);
  return { ok: false as const, error: fallback };
}

// ════════════════════════════════════════════════════════════════════════════
// acceptAssignment — rider explicitly accepts an assignment (sets acceptedAt).
// ════════════════════════════════════════════════════════════════════════════
export async function acceptAssignment(
  assignmentId: string
): Promise<{ ok: true; assignmentId: string } | { ok: false; error: string }> {
  const ctx = await getRiderForCurrentUser();
  if (!ctx) return { ok: false, error: "NOT_RIDER" };
  const { user, rider } = ctx;

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.findUnique({
        where: { id: assignmentId },
        include: { subOrder: { select: { orderId: true } } },
      });
      if (!assignment) throw new Error("NOT_FOUND");
      if (assignment.riderId !== rider.id) throw new Error("NOT_OWNER");
      if (assignment.acceptedAt) throw new Error("ALREADY_ACCEPTED");

      await tx.assignment.update({
        where: { id: assignment.id },
        data: { acceptedAt: new Date() },
      });
      await tx.rider.update({
        where: { id: rider.id },
        data: { status: "EN_ROUTE_TO_STORE" },
      });
      await tx.orderEvent.create({
        data: {
          orderId: assignment.subOrder.orderId,
          type: "RIDER_ACCEPTED_ASSIGNMENT",
          actorId: user.id,
          payload: { riderId: rider.id, assignmentId: assignment.id },
        },
      });
      return assignment.subOrder.orderId;
    });

    revalidateRiderPaths(orderId);
    return { ok: true, assignmentId };
  } catch (e) {
    return toFailure(e, "[ACCEPT_ASSIGNMENT_ERROR]", "ACCEPT_FAILED");
  }
}

// ════════════════════════════════════════════════════════════════════════════
// confirmPickupWithOtp — rider types the merchant's pickup OTP at the store.
// ════════════════════════════════════════════════════════════════════════════
export async function confirmPickupWithOtp(
  assignmentId: string,
  otp: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getRiderForCurrentUser();
  if (!ctx) return { ok: false, error: "NOT_RIDER" };
  const { user, rider } = ctx;

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.findUnique({
        where: { id: assignmentId },
        include: {
          subOrder: {
            select: { id: true, status: true, pickupOtp: true, orderId: true },
          },
        },
      });
      if (!assignment) throw new Error("NOT_FOUND");
      if (assignment.riderId !== rider.id) throw new Error("NOT_OWNER");
      if (!assignment.acceptedAt) throw new Error("NOT_ACCEPTED");
      if (assignment.subOrder.status !== "PACKED")
        throw new Error("INVALID_STATE");
      if (
        !assignment.subOrder.pickupOtp ||
        (otp ?? "").trim() !== assignment.subOrder.pickupOtp
      )
        throw new Error("INVALID_OTP");

      const now = new Date();
      await tx.assignment.update({
        where: { id: assignment.id },
        data: { pickedAt: now },
      });
      await tx.subOrder.update({
        where: { id: assignment.subOrder.id },
        data: { status: "PICKED_UP", pickedUpAt: now },
      });
      await tx.rider.update({
        where: { id: rider.id },
        data: { status: "EN_ROUTE_TO_CUSTOMER" },
      });
      await tx.orderEvent.create({
        data: {
          orderId: assignment.subOrder.orderId,
          type: "SUBORDER_PICKED_UP",
          actorId: user.id,
          payload: {
            riderId: rider.id,
            assignmentId: assignment.id,
            subOrderId: assignment.subOrder.id,
          },
        },
      });
      return assignment.subOrder.orderId;
    });

    revalidateRiderPaths(orderId);
    return { ok: true };
  } catch (e) {
    return toFailure(e, "[CONFIRM_PICKUP_ERROR]", "PICKUP_FAILED");
  }
}

// ════════════════════════════════════════════════════════════════════════════
// confirmDeliveryWithOtp — rider types the customer's drop OTP at the door.
// When every sub-order is delivered the parent order becomes DELIVERED;
// completedAt is only set for NORMAL orders (TRIAL waits for settlement).
// ════════════════════════════════════════════════════════════════════════════
export async function confirmDeliveryWithOtp(
  assignmentId: string,
  otp: string
): Promise<
  { ok: true; orderDelivered: boolean } | { ok: false; error: string }
> {
  const ctx = await getRiderForCurrentUser();
  if (!ctx) return { ok: false, error: "NOT_RIDER" };
  const { user, rider } = ctx;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.findUnique({
        where: { id: assignmentId },
        include: {
          subOrder: {
            select: {
              id: true,
              status: true,
              dropOtp: true,
              orderId: true,
              order: {
                select: {
                  id: true,
                  type: true,
                  status: true,
                  subOrders: { select: { id: true, status: true } },
                },
              },
            },
          },
        },
      });
      if (!assignment) throw new Error("NOT_FOUND");
      if (assignment.riderId !== rider.id) throw new Error("NOT_OWNER");
      if (assignment.subOrder.status !== "PICKED_UP")
        throw new Error("INVALID_STATE");
      if (
        !assignment.subOrder.dropOtp ||
        (otp ?? "").trim() !== assignment.subOrder.dropOtp
      )
        throw new Error("INVALID_OTP");

      const now = new Date();
      const subOrderId = assignment.subOrder.id;
      const order = assignment.subOrder.order;

      await tx.assignment.update({
        where: { id: assignment.id },
        data: { deliveredAt: now },
      });
      await tx.subOrder.update({
        where: { id: subOrderId },
        data: { status: "DELIVERED", deliveredAt: now },
      });

      // Are all sibling sub-orders delivered now?
      const allDelivered = order.subOrders.every((s) =>
        s.id === subOrderId ? true : s.status === "DELIVERED"
      );
      let orderDelivered = false;
      if (allDelivered && order.status !== "DELIVERED") {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "DELIVERED",
            // NORMAL orders close at delivery; TRIAL closes on settlement.
            ...(order.type === "NORMAL" ? { completedAt: now } : {}),
          },
        });
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            type: "ORDER_DELIVERED",
            actorId: user.id,
            payload: {
              orderId: order.id,
              trigger: "RIDER_DROP_OTP",
              completedAtSet: order.type === "NORMAL",
            },
          },
        });
        orderDelivered = true;
      }

      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "SUBORDER_DELIVERED",
          actorId: user.id,
          payload: {
            riderId: rider.id,
            assignmentId: assignment.id,
            subOrderId,
          },
        },
      });

      // Free the rider if nothing else is in flight
      const stillActive = await tx.assignment.count({
        where: { riderId: rider.id, deliveredAt: null },
      });
      if (stillActive === 0) {
        await tx.rider.update({
          where: { id: rider.id },
          data: { status: "AVAILABLE" },
        });
      }

      return { orderId: order.id, orderDelivered };
    });

    revalidateRiderPaths(result.orderId);
    return { ok: true, orderDelivered: result.orderDelivered };
  } catch (e) {
    return toFailure(e, "[CONFIRM_DELIVERY_ERROR]", "DELIVERY_FAILED");
  }
}
