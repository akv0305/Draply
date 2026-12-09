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
