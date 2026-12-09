import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RejectAssignmentButton } from "@/components/rider/reject-assignment-button";

export const dynamic = "force-dynamic";

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function subOrderStatusColor(s: string): string {
  if (s === "PACKED") return "bg-amber-100 text-amber-800 border-amber-200";
  if (s === "PICKED_UP") return "bg-blue-100 text-blue-800 border-blue-200";
  if (s === "DELIVERED") return "bg-green-100 text-green-800 border-green-200";
  if (s === "CANCELLED" || s === "REJECTED")
    return "bg-red-100 text-red-800 border-red-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

// ════════════════════════════════════════════════════════════════════════════
// Rider dashboard — read-only. Server Component.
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
        include: {
          store: { select: { name: true, city: true, pincode: true } },
          order: {
            select: {
              id: true,
              placedAt: true,
              totalPaise: true,
              paymentMode: true,
              type: true,
              deliveryAddress: {
                select: { label: true, city: true, pincode: true },
              },
            },
          },
          items: { select: { id: true } },
        },
      },
    },
  });

  // Group by sub-order status.
  // ACCEPTED is included: riders are auto-assigned when the merchant accepts,
  // so they must see (and be able to decline) the order before it is packed.
  const ACTIVE_STATUSES = ["ACCEPTED", "PACKED", "PICKED_UP"];
  const active = assignments.filter((a) =>
    ACTIVE_STATUSES.includes(a.subOrder.status)
  );
  const delivered = assignments.filter((a) => a.subOrder.status === "DELIVERED");
  const other = assignments.filter(
    (a) => ![...ACTIVE_STATUSES, "DELIVERED"].includes(a.subOrder.status)
  );

  const otherCounts = other.reduce<Record<string, number>>((acc, a) => {
    acc[a.subOrder.status] = (acc[a.subOrder.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* ── Section A: rider header card ─────────────────────────────────── */}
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

      {/* ── Section B: active assignments ────────────────────────────────── */}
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
            return (
              <Card key={a.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs text-muted-foreground">
                      {so.id.slice(0, 8)}…
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${subOrderStatusColor(
                        so.status
                      )}`}
                    >
                      {so.status}
                    </span>
                  </div>

                  <p>
                    <span className="font-semibold">{so.store.name}</span>{" "}
                    <span className="text-sm text-muted-foreground">
                      · {so.store.city} · {so.store.pincode}
                    </span>
                  </p>

                  <p className="text-sm">
                    Deliver to: {addr.label} · {addr.city} · {addr.pincode}
                  </p>

                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span>
                      {so.items.length} item{so.items.length !== 1 ? "s" : ""} ·{" "}
                      {fmt(so.order.totalPaise)} · {so.order.paymentMode}
                    </span>
                    {so.order.type === "TRIAL" && (
                      <span className="rounded-full border border-indigo-200 bg-indigo-100 px-2 py-0.5 text-xs text-indigo-800">
                        TRIAL
                      </span>
                    )}
                  </p>

                  {so.status === "PACKED" && (
                    <p className="inline-block rounded border border-amber-200 bg-amber-50 px-2 py-1 font-mono text-sm">
                      Pickup OTP: {so.pickupOtp ?? "—"}
                    </p>
                  )}
                  {so.status === "PICKED_UP" && (
                    <p className="inline-block rounded border border-blue-200 bg-blue-50 px-2 py-1 font-mono text-sm">
                      Drop OTP: {so.dropOtp ?? "—"}
                    </p>
                  )}

                  {a.pickedAt === null &&
                    ["ACCEPTED", "PACKED"].includes(so.status) && (
                      <div className="pt-1">
                        <RejectAssignmentButton
                          assignmentId={a.id}
                          subOrderShortId={so.id.slice(0, 8)}
                        />
                      </div>
                    )}
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      {/* ── Section C: delivered ─────────────────────────────────────────── */}
      {delivered.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">
            Delivered ({delivered.length})
          </h2>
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

      {/* ── Section D: other states ──────────────────────────────────────── */}
      {other.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Other ({other.length}):{" "}
          {Object.entries(otherCounts)
            .map(([status, n]) => `${status} ${n}`)
            .join(" · ")}
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        This dashboard is read-only. Pickup/delivery actions (with OTP entry and
        photo verification) are in the next release.
      </p>
    </div>
  );
}
