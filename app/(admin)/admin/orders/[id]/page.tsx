import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtDate = (d: Date) =>
  new Date(d).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

function orderStatusColor(s: string): string {
  if (s === "PAID" || s === "STORE_NOTIFIED" || s === "DELIVERED")
    return "bg-green-100 text-green-800 border-green-200";
  if (s === "CREATED" || s === "PAYMENT_PENDING")
    return "bg-amber-100 text-amber-800 border-amber-200";
  if (s === "CANCELLED" || s === "FAILED")
    return "bg-red-100 text-red-800 border-red-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function subOrderStatusColor(status: string): string {
  if (status === "PENDING")
    return "bg-amber-100 text-amber-800 border-amber-200";
  if (status === "ACCEPTED" || status === "PACKED" || status === "PICKED_UP")
    return "bg-blue-100 text-blue-800 border-blue-200";
  if (status === "DELIVERED")
    return "bg-green-100 text-green-800 border-green-200";
  if (status === "CANCELLED" || status === "REJECTED")
    return "bg-red-100 text-red-800 border-red-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

// Extract "from → to" from an event payload, if present.
function transitionText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return null;
  const p = payload as Record<string, unknown>;
  if (p.from === undefined && p.to === undefined) return null;
  return `${String(p.from ?? "—")} → ${String(p.to ?? "—")}`;
}

interface PageProps {
  params: { id: string };
}

// ════════════════════════════════════════════════════════════════════════════
// Admin order detail — Server Component (admin scope, no ownership filter)
// ════════════════════════════════════════════════════════════════════════════
export default async function AdminOrderDetailPage({ params }: PageProps) {
  // ── 1. Auth guard (defense in depth) ─────────────────────────────────────
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "ADMIN") redirect("/");

  // ── 2. Fetch order ────────────────────────────────────────────────────────
  const order = await prisma.order.findUnique({
    where: { id: params.id },
    include: {
      user: { select: { phone: true, name: true } },
      deliveryAddress: true,
      items: {
        include: {
          variant: {
            include: { product: { select: { title: true } } },
          },
        },
      },
      subOrders: {
        include: {
          store: {
            select: {
              name: true,
              city: true,
              pincode: true,
              merchant: { select: { displayName: true } },
            },
          },
          items: { select: { id: true } },
        },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!order) notFound();

  // ── 3. Audit trail ────────────────────────────────────────────────────────
  const events = await prisma.orderEvent.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "asc" },
  });

  const addr = order.deliveryAddress;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <Link
        href="/admin"
        className="inline-block text-sm text-rose-600 hover:underline"
      >
        ← Back to admin
      </Link>

      {/* ── Order header ─────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="font-mono text-xl font-bold">
              Order {order.id.slice(0, 8)}…
            </h1>
            <span
              className={`inline-flex items-center self-start rounded-full border px-3 py-1 text-xs font-semibold ${orderStatusColor(
                order.status
              )}`}
            >
              {order.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {fmtDate(order.placedAt)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Customer</p>
              <p className="font-semibold">{order.user.phone}</p>
              {order.user.name && <p>{order.user.name}</p>}
            </div>
            <div>
              <p className="text-muted-foreground">Payment</p>
              <p className="font-semibold">
                {order.paymentMode} · {order.paymentStatus}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Delivery address ─────────────────────────────────────────────── */}
      <Card>
        <CardContent className="space-y-0.5 pt-5 text-sm">
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">
            Delivery address
          </h2>
          {addr ? (
            <>
              <p className="font-semibold">{addr.label}</p>
              <p>{addr.line1}</p>
              {addr.line2 && <p>{addr.line2}</p>}
              <p className="text-muted-foreground">
                {addr.city} · {addr.state} {addr.pincode}
              </p>
            </>
          ) : (
            <p>—</p>
          )}
        </CardContent>
      </Card>

      {/* ── Totals ───────────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-5">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              <tr>
                <td className="py-2 text-muted-foreground">Items total</td>
                <td className="py-2 text-right">
                  {fmt(order.itemsTotalPaise)}
                </td>
              </tr>
              <tr>
                <td className="py-2 text-muted-foreground">Delivery fee</td>
                <td className="py-2 text-right">
                  {fmt(order.deliveryFeePaise)}
                </td>
              </tr>
              <tr>
                <td className="py-2 text-muted-foreground">Discount</td>
                <td className="py-2 text-right">{fmt(order.discountPaise)}</td>
              </tr>
              <tr>
                <td className="py-2 text-muted-foreground">Tax</td>
                <td className="py-2 text-right">{fmt(order.taxPaise)}</td>
              </tr>
              <tr>
                <td className="py-2 font-bold">Total</td>
                <td className="py-2 text-right font-bold">
                  {fmt(order.totalPaise)}
                </td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* ── Sub-orders ───────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">
          Sub-orders ({order.subOrders.length})
        </h2>
        {order.subOrders.map((so) => (
          <Card key={so.id} className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{so.store.name}</span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${subOrderStatusColor(
                  so.status
                )}`}
              >
                {so.status}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              by {so.store.merchant.displayName} · {so.store.city}{" "}
              {so.store.pincode}
            </p>
            <p className="text-xs text-muted-foreground">
              {so.items.length} item{so.items.length !== 1 ? "s" : ""} · Pickup
              OTP: {so.pickupOtp ?? "—"} · Drop OTP: {so.dropOtp ?? "—"}
            </p>
          </Card>
        ))}
      </div>

      {/* ── Items ────────────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Items ({order.items.length})</h2>
        <Card>
          <CardContent className="divide-y p-0">
            {order.items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-4 px-6 py-3"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold">{item.variant.product.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.variant.size} · {item.variant.color} · {item.qty} ×{" "}
                    {fmt(item.unitPricePaise)}
                  </p>
                </div>
                <p className="shrink-0 text-right font-semibold">
                  {fmt(item.lineTotalPaise)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* ── Audit trail ──────────────────────────────────────────────────── */}
      {events.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">
            Audit trail ({events.length} events)
          </h2>
          <Card>
            <CardContent className="divide-y p-0">
              {events.map((ev) => {
                const t = transitionText(ev.payload);
                return (
                  <div
                    key={ev.id}
                    className="px-6 py-2 text-xs text-muted-foreground"
                  >
                    {fmtDate(ev.createdAt)} ·{" "}
                    <span className="font-medium text-foreground">
                      {ev.type}
                    </span>
                    {t && <> · {t}</>}
                    {ev.actorId && <> · actor: {ev.actorId.slice(0, 8)}…</>}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
