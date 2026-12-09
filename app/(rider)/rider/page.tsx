import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RejectAssignmentButton } from "@/components/rider/reject-assignment-button";
import { AcceptAssignmentButton } from "@/components/rider/accept-assignment-button";
import { PickupOtpForm } from "@/components/rider/pickup-otp-form";
import { DeliveryOtpForm } from "@/components/rider/delivery-otp-form";

export const dynamic = "force-dynamic";

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// ════════════════════════════════════════════════════════════════════════════
// Rider dashboard — state-driven. Server Component.
// NOTE: pickup / drop OTPs are never selected or rendered here. The merchant
// shows the pickup OTP, the customer shows the drop OTP; the rider types them.
// ════════════════════════════════════════════════════════════════════════════
export default async function RiderDashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/rider");

  const rider = await prisma.rider.findFirst({ where: { userId: user.id } });

  if (!rider) {
    return (
      <Card className="mx-auto max-w-md">
        <CardContent className="space-y-3 p-6 text-center">
          <p className="text-sm text-muted-foreground">
            You are not a registered rider. Contact support.
          </p>
          <Link href="/" className="text-sm text-rose-600 hover:underline">
            ← Back to home
          </Link>
        </CardContent>
      </Card>
    );
  }

  const assignments = await prisma.assignment.findMany({
    where: { riderId: rider.id },
    orderBy: { assignedAt: "desc" },
    take: 20,
    include: {
      subOrder: {
        select: {
          id: true,
          status: true,
          store: {
            select: { name: true, addressLine: true, city: true, pincode: true },
          },
          order: {
            select: {
              id: true,
              totalPaise: true,
              paymentMode: true,
              type: true,
              deliveryAddress: {
                select: {
                  label: true,
                  line1: true,
                  line2: true,
                  city: true,
                  pincode: true,
                },
              },
            },
          },
          items: { select: { id: true } },
        },
      },
    },
  });

  const ACTIVE_STATUSES = ["ACCEPTED", "PACKED", "PICKED_UP"];
  const active = assignments.filter((a) =>
    ACTIVE_STATUSES.includes(a.subOrder.status)
  );
  const delivered = assignments
    .filter((a) => a.subOrder.status === "DELIVERED")
    .slice(0, 5);
  const other = assignments.filter(
    (a) => ![...ACTIVE_STATUSES, "DELIVERED"].includes(a.subOrder.status)
  );
  const otherCounts = other.reduce<Record<string, number>>((acc, a) => {
    acc[a.subOrder.status] = (acc[a.subOrder.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* ── Rider header card ────────────────────────────────────────────── */}
      <div className="rounded-2xl border p-4">
        <h1 className="text-xl font-bold">Hi, {user.name ?? user.phone}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{rider.vehicle}</span>
          <Badge variant="outline">{rider.status}</Badge>
          <span>
            {assignments.length} assignment
            {assignments.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {/* ── Active assignments ───────────────────────────────────────────── */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          Active assignments ({active.length})
        </h2>

        {active.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No active assignments right now. Check back soon.
            </CardContent>
          </Card>
        ) : (
          active.map((a) => {
            const so = a.subOrder;
            const addr = so.order.deliveryAddress;
            const shortId = so.id.slice(0, 8);

            // State machine for this card
            const isPickedUp = so.status === "PICKED_UP";
            const isNew =
              a.acceptedAt === null &&
              (so.status === "ACCEPTED" || so.status === "PACKED");
            const isAccepted =
              a.acceptedAt !== null &&
              (so.status === "ACCEPTED" || so.status === "PACKED");

            const badge = isPickedUp
              ? {
                  text: "PICKED UP — Deliver to customer",
                  cls: "bg-blue-100 text-blue-800 border-blue-200",
                }
              : isAccepted
              ? {
                  text: "ACCEPTED — Go to store",
                  cls: "bg-amber-100 text-amber-800 border-amber-200",
                }
              : {
                  text: "NEW",
                  cls: "bg-rose-100 text-rose-800 border-rose-200",
                };

            return (
              <Card key={a.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs text-muted-foreground">
                      {shortId}…
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>

                  {/* Store — the pickup target (prominent until pickup) */}
                  <div
                    className={
                      isPickedUp
                        ? "text-sm text-muted-foreground"
                        : "rounded-lg border bg-muted/30 p-3"
                    }
                  >
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Pickup from
                    </p>
                    <p className="font-semibold text-foreground">
                      {so.store.name}
                    </p>
                    <p className="text-sm">
                      {so.store.addressLine} · {so.store.city} ·{" "}
                      {so.store.pincode}
                    </p>
                  </div>

                  {/* Delivery address — the drop target (prominent after pickup) */}
                  <div
                    className={
                      isPickedUp
                        ? "rounded-lg border bg-muted/30 p-3"
                        : "text-sm text-muted-foreground"
                    }
                  >
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Deliver to
                    </p>
                    <p className="text-sm font-medium text-foreground">
                      {addr.label}
                    </p>
                    <p className="text-sm">
                      {addr.line1}
                      {addr.line2 ? `, ${addr.line2}` : ""} · {addr.city} ·{" "}
                      {addr.pincode}
                    </p>
                  </div>

                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span>
                      {so.items.length} item{so.items.length !== 1 ? "s" : ""} ·{" "}
                      {fmt(so.order.totalPaise)} · {so.order.paymentMode}
                    </span>
                    {so.order.type === "TRIAL" ? (
                      <span className="rounded-full border border-indigo-200 bg-indigo-100 px-2 py-0.5 text-xs text-indigo-800">
                        TRIAL
                      </span>
                    ) : (
                      <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                        NORMAL
                      </span>
                    )}
                  </p>

                  {/* ── State-specific actions ─────────────────────────── */}
                  {isNew && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <AcceptAssignmentButton assignmentId={a.id} />
                      <RejectAssignmentButton
                        assignmentId={a.id}
                        subOrderShortId={shortId}
                      />
                    </div>
                  )}

                  {isAccepted && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-muted-foreground">
                        Ask merchant for the pickup OTP.
                      </p>
                      <div className="flex flex-wrap items-start gap-2">
                        <PickupOtpForm
                          assignmentId={a.id}
                          subOrderShortId={shortId}
                        />
                        {a.pickedAt === null && (
                          <RejectAssignmentButton
                            assignmentId={a.id}
                            subOrderShortId={shortId}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {isPickedUp && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-muted-foreground">
                        Ask customer for the drop OTP.
                      </p>
                      <DeliveryOtpForm
                        assignmentId={a.id}
                        subOrderShortId={shortId}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      {/* ── Recently delivered (last 5) ──────────────────────────────────── */}
      {delivered.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Recently delivered</h2>
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left">
                    <th className="whitespace-nowrap px-4 py-3 font-medium">
                      Sub-order ID
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">
                      Store
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">
                      Delivered at
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">
                      Payment
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {delivered.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                        {a.subOrder.id.slice(0, 8)}…
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {a.subOrder.store.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {a.deliveredAt
                          ? new Date(a.deliveredAt).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {a.subOrder.order.paymentMode}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </section>
      )}

      {/* ── Other states ─────────────────────────────────────────────────── */}
      {other.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Other ({other.length}):{" "}
          {Object.entries(otherCounts)
            .map(([status, n]) => `${status} ${n}`)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
