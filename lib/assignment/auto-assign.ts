// server-only helper — do NOT import in Client Components
import type { Prisma } from "@prisma/client";
import { haversineKm, getRiderMaxRadiusKm } from "@/lib/geo/haversine";

export type AutoAssignResult =
  | {
      ok: true;
      assignmentId: string;
      riderId: string;
      distanceKm: number;
      /** true when an Assignment already existed (idempotent no-op). */
      existing?: boolean;
    }
  | {
      ok: false;
      reason: "NO_CANDIDATES" | "STORE_MISSING_COORDS" | "ASSIGNMENT_FAILED";
      detail?: string;
    };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Pick the best available rider for a sub-order and create its Assignment.
 *
 * Candidate pool: riders with status AVAILABLE/ASSIGNED, known coordinates,
 * within NEXT_PUBLIC_RIDER_MAX_RADIUS_KM of the store, and who have not
 * previously rejected this sub-order (RejectedAssignment).
 * Ranking: fewest active assignments, then nearest, then riderId ascending.
 *
 * Takes the caller's transaction client so it can be bundled with other
 * writes. It does NOT write OrderEvents; the caller does that.
 */
export async function autoAssignRiderForSubOrder(
  tx: Prisma.TransactionClient,
  subOrderId: string
): Promise<AutoAssignResult> {
  // 1. Load sub-order + store coordinates + any existing assignment
  const subOrder = await tx.subOrder.findUnique({
    where: { id: subOrderId },
    include: {
      store: { select: { id: true, lat: true, lng: true } },
      assignment: { select: { id: true, riderId: true } },
    },
  });
  if (!subOrder) {
    return {
      ok: false,
      reason: "ASSIGNMENT_FAILED",
      detail: "SUBORDER_NOT_FOUND",
    };
  }

  // 2. Idempotent: already assigned → echo the existing assignment
  if (subOrder.assignment) {
    return {
      ok: true,
      assignmentId: subOrder.assignment.id,
      riderId: subOrder.assignment.riderId,
      distanceKm: 0,
      existing: true,
    };
  }

  const { lat: storeLat, lng: storeLng } = subOrder.store;
  if (!storeLat || !storeLng) {
    return { ok: false, reason: "STORE_MISSING_COORDS" };
  }
  const storePoint = { lat: storeLat, lng: storeLng };

  // 3. Riders who already rejected this sub-order are excluded
  const rejected = await tx.rejectedAssignment.findMany({
    where: { subOrderId },
    select: { riderId: true },
  });
  const excludedIds = rejected.map((r) => r.riderId);

  // 4. Candidate riders (coordinates known, assignable status)
  const riders = await tx.rider.findMany({
    where: {
      status: { in: ["AVAILABLE", "ASSIGNED"] },
      lat: { not: null },
      lng: { not: null },
      ...(excludedIds.length > 0 ? { id: { notIn: excludedIds } } : {}),
    },
    select: { id: true, lat: true, lng: true },
  });

  // 5. Radius filter
  const maxKm = getRiderMaxRadiusKm();
  const inRadius = riders
    .map((r) => ({
      id: r.id,
      distanceKm: haversineKm(storePoint, { lat: r.lat!, lng: r.lng! }),
    }))
    .filter((r) => r.distanceKm <= maxKm);

  // 6. Nobody close enough
  if (inRadius.length === 0) {
    return { ok: false, reason: "NO_CANDIDATES" };
  }

  // 7. Active assignment load per candidate (not yet delivered)
  const loads = await tx.assignment.groupBy({
    by: ["riderId"],
    where: {
      riderId: { in: inRadius.map((r) => r.id) },
      deliveredAt: null,
    },
    _count: { _all: true },
  });
  const loadByRider = new Map(loads.map((l) => [l.riderId, l._count._all]));

  // 8. Fewest active, then nearest, then riderId (deterministic)
  const ranked = inRadius
    .map((r) => ({ ...r, active: loadByRider.get(r.id) ?? 0 }))
    .sort(
      (a, b) =>
        a.active - b.active ||
        a.distanceKm - b.distanceKm ||
        a.id.localeCompare(b.id)
    );
  const winner = ranked[0]!;

  // 9. Create assignment + mark rider ASSIGNED
  const assignment = await tx.assignment.create({
    data: { subOrderId, riderId: winner.id, assignedAt: new Date() },
    select: { id: true },
  });
  await tx.rider.update({
    where: { id: winner.id },
    data: { status: "ASSIGNED" },
  });

  // 10.
  return {
    ok: true,
    assignmentId: assignment.id,
    riderId: winner.id,
    distanceKm: round2(winner.distanceKm),
  };
}

/**
 * Write the audit OrderEvent for an auto-assign attempt. Callers invoke this
 * inside the same transaction. An idempotent no-op (assignment already
 * existed) writes nothing.
 */
export async function recordAutoAssignEvent(
  tx: Prisma.TransactionClient,
  orderId: string,
  result: AutoAssignResult,
  trigger: "MERCHANT_ACCEPT" | "AUTO_SIMULATOR",
  actorId?: string
): Promise<void> {
  if (result.ok) {
    if (result.existing) return;
    await tx.orderEvent.create({
      data: {
        orderId,
        type: "RIDER_AUTO_ASSIGNED",
        actorId: actorId ?? null,
        payload: {
          riderId: result.riderId,
          assignmentId: result.assignmentId,
          distanceKm: result.distanceKm,
          trigger,
        },
      },
    });
    return;
  }
  await tx.orderEvent.create({
    data: {
      orderId,
      type: "RIDER_ASSIGNMENT_FAILED",
      actorId: actorId ?? null,
      payload: {
        reason: result.reason,
        ...(result.detail ? { detail: result.detail } : {}),
        trigger,
      },
    },
  });
}
