import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/current-user";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { OrderProgressPoller } from "@/components/customer/order-progress-poller";
import { ReturnRequestButton } from "@/components/customer/return-request-button";
import {
  computeTrialTotals,
  getReturnWindowDays,
  getTrialDepositPct,
} from "@/lib/trial/config";
import { TrialDecisions } from "@/components/customer/trial-decisions";

export const dynamic = "force-dynamic";

// ── Money formatter ───────────────────────────────────────────────────────────
function fmt(paise: number) {
  return "₹" + (paise / 100).toLocaleString("en-IN");
}

// ── Return status → badge colour ──────────────────────────────────────────────
function returnStatusColor(s: string): string {
  if (s === "REQUESTED") return "bg-amber-100 text-amber-800 border-amber-200";
  if (
    s === "APPROVED" ||
    s === "QC_PASSED" ||
    s === "REFUND_INITIATED" ||
    s === "REFUND_COMPLETED" ||
    s === "CLOSED"
  )
    return "bg-green-100 text-green-800 border-green-200";
  if (s === "REJECTED" || s === "QC_FAILED")
    return "bg-red-100 text-red-800 border-red-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

// ════════════════════════════════════════════════════════════════════════════
// Order detail page — minimal placeholder (full UI in Prompt #8)
// ════════════════════════════════════════════════════════════════════════════
export default async function OrderDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/orders/${params.id}`);

  const order = await prisma.order.findUnique({
    where: { id: params.id },
    include: {
      deliveryAddress: true,
      items: {
        include: {
          variant: {
            include: {
              product: { select: { title: true } },
            },
          },
          returns: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, status: true, reason: true, createdAt: true },
          },
        },
      },
      subOrders: {
        include: {
          store: { select: { name: true, pincode: true } },
        },
      },
      trial: {
        include: {
          items: { select: { orderItemId: true, decision: true } },
        },
      },
    },
  });

  if (!order || order.userId !== user.id) notFound();

  const isComplete =
    order.status === "DELIVERED" ||
    order.status === "CANCELLED" ||
    order.status === "FAILED";

  // ── Returns eligibility ───────────────────────────────────────────────────
  // An order is "closed" once completedAt is set (non-trial: at delivery;
  // trial: after settlement). The window runs from completedAt; legacy orders
  // with a null completedAt fall back to placedAt.
  const isDelivered = order.status === "DELIVERED";
  const windowDays = getReturnWindowDays();
  const isOrderClosed = Boolean(order.completedAt);
  const referenceDate = order.completedAt ?? order.placedAt;
  const ageMs = Date.now() - new Date(referenceDate).getTime();
  const withinReturnWindow = ageMs < windowDays * 24 * 60 * 60 * 1000;
  // Legacy: DELIVERED non-trial orders from before completedAt was set at
  // delivery are still treated as closed (placedAt fallback above).
  const isLegacyClosed =
    !order.completedAt && isDelivered && order.type !== "TRIAL";
  const canRequestReturnsOnOrder =
    (isOrderClosed || isLegacyClosed) && withinReturnWindow;
  const hasReturnableItems = order.items.some(
    (i) => !i.isTrial && i.returns.length === 0
  );

  // ── Trial info (read-only; decisions UI comes later) ──────────────────────
  // Pending liability is computed, not stored, using the current deposit %.
  const isTrialOrder = order.type === "TRIAL";
  const pendingLiabilityPaise = computeTrialTotals(
    order.items.map((i) => ({
      pricePaise: i.unitPricePaise,
      qty: i.qty,
      isTrialSelected: i.isTrial,
      isTrialEligible: true,
    })),
    getTrialDepositPct()
  ).pendingLiabilityPaise;

  // ── Trial decision state ──────────────────────────────────────────────────
  const trialItems = order.items.filter((i) => i.isTrial);
  const trial = order.trial;
  const isAlreadyConfirmed = !!trial && trial.items.length > 0;
  const isSettled = !!trial?.closedAt;

  const initialReturnItemIds = trial
    ? trial.items
        .filter((ti) => ti.decision === "RETURNED")
        .map((ti) => ti.orderItemId)
    : [];

  // Settlement from stored decisions (same formula as the server action).
  let settlementPaise = 0;
  let settlementType: "COLLECT" | "REFUND" | "NONE" | null = null;
  if (isAlreadyConfirmed) {
    const pct = getTrialDepositPct();
    for (const item of trialItems) {
      const lineTotal = item.unitPricePaise * item.qty;
      const depositForLine = Math.round((lineTotal * pct) / 100);
      if (initialReturnItemIds.includes(item.id))
        settlementPaise -= depositForLine;
      else settlementPaise += lineTotal - depositForLine;
    }
    settlementType =
      settlementPaise > 0 ? "COLLECT" : settlementPaise < 0 ? "REFUND" : "NONE";
  }

  // Show the decision component while delivered, and keep it (Case C) once
  // settled, when the order has moved on to COMPLETED.
  const showTrialDecisions =
    isTrialOrder &&
    trialItems.length > 0 &&
    (isDelivered || (order.status === "COMPLETED" && isSettled));

  const netPaidPaise =
    order.totalPaise +
    (settlementPaise > 0 ? settlementPaise : 0) -
    (settlementPaise < 0 ? Math.abs(settlementPaise) : 0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      {/* ── Back link ───────────────────────────────────────────────────────── */}
      <Link href="/orders" className="text-sm text-rose-600 hover:underline">
        ← Back to orders
      </Link>

      {/* ── Auto-progress poller (demo mode) ────────────────────────────────── */}
      <div className="mt-3 mb-1">
        <OrderProgressPoller orderId={order.id} isComplete={isComplete} />
      </div>

      {/* ── Success banner ──────────────────────────────────────────────────── */}
      <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 p-6 text-center">
        <div className="mb-2 text-5xl">✅</div>
        <h1 className="text-2xl font-bold text-emerald-900">Order placed!</h1>
        <p className="mt-1 text-sm text-emerald-700">
          Order ID:{" "}
          <span className="font-mono text-xs">{order.id}</span>
        </p>
        <p className="mt-2 text-xs text-emerald-600">
          Estimated delivery in 30 minutes
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4 p-5">
          {/* ── Order header ──────────────────────────────────────────────── */}
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-zinc-900">Order summary</h2>
            <div className="flex items-center gap-2">
              {isTrialOrder && (
                <span className="rounded-full border border-indigo-200 bg-indigo-100 px-2 py-0.5 text-xs text-indigo-800">
                  TRIAL
                </span>
              )}
              <Badge variant="secondary">{order.status}</Badge>
            </div>
          </div>
          <Separator />

          {/* ── Items list ────────────────────────────────────────────────── */}
          <div className="space-y-2">
            {order.items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {item.variant.product.title}
                    {item.isTrial && (
                      <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-normal text-indigo-700">
                        Trial
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {item.variant.size} · {item.variant.color} · Qty {item.qty}
                  </p>
                  {item.returns.length > 0 ? (
                    <span
                      className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-xs ${returnStatusColor(
                        item.returns[0]!.status
                      )}`}
                    >
                      Return: {item.returns[0]!.status}
                    </span>
                  ) : canRequestReturnsOnOrder && !item.isTrial ? (
                    <div className="mt-2">
                      <ReturnRequestButton
                        orderItemId={item.id}
                        productTitle={item.variant.product.title}
                      />
                    </div>
                  ) : null}
                </div>
                <span className="font-medium">{fmt(item.lineTotalPaise)}</span>
              </div>
            ))}
            {(isOrderClosed || isLegacyClosed) && hasReturnableItems && (
              <p className="pt-1 text-xs text-muted-foreground">
                {canRequestReturnsOnOrder
                  ? `Return window: ${windowDays} days from order completion. Submit any issues now.`
                  : `Return window has closed (${windowDays} days from order completion).`}
              </p>
            )}
          </div>

          {/* ── Trial decisions (keep / return → settlement) ──────────────── */}
          {showTrialDecisions && (
            <TrialDecisions
              orderId={order.id}
              depositPct={getTrialDepositPct()}
              items={trialItems.map((i) => ({
                orderItemId: i.id,
                productTitle: i.variant.product.title,
                size: i.variant.size,
                color: i.variant.color,
                qty: i.qty,
                unitPricePaise: i.unitPricePaise,
              }))}
              initialReturnItemIds={initialReturnItemIds}
              isAlreadyConfirmed={isAlreadyConfirmed}
              settlementPaise={settlementPaise}
              settlementType={settlementType}
              isSettled={isSettled}
            />
          )}

          <Separator />

          {/* ── Totals ────────────────────────────────────────────────────── */}
          <div className="space-y-1.5 text-sm">
            {isTrialOrder && isOrderClosed && isAlreadyConfirmed ? (
              // ── Trial, settled: clean final summary ─────────────────────
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Order summary
                </h3>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Gross items total</span>
                  <span>{fmt(order.itemsTotalPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Deposit paid at checkout</span>
                  <span>{fmt(order.totalPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Trial settlement</span>
                  <span>
                    {fmt(Math.abs(settlementPaise))} (
                    {settlementType === "COLLECT"
                      ? "collected"
                      : settlementType === "REFUND"
                      ? "refunded"
                      : "none"}
                    )
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between text-base font-bold">
                  <span>Total paid (final)</span>
                  <span>{fmt(netPaidPaise)}</span>
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Items total</span>
                  <span>{fmt(order.itemsTotalPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Delivery</span>
                  <span className="text-emerald-600">FREE</span>
                </div>
                <div className="flex justify-between pt-1 text-base font-semibold">
                  <span>{isTrialOrder ? "Deposit paid" : "Total paid"}</span>
                  <span>{fmt(order.totalPaise)}</span>
                </div>
                {isTrialOrder && !isAlreadyConfirmed && (
                  <p className="text-xs text-muted-foreground">
                    Deposit paid: {fmt(order.totalPaise)}. Pending liability (to
                    be settled after trial decisions):{" "}
                    {fmt(pendingLiabilityPaise)}.
                  </p>
                )}
                {isTrialOrder && isAlreadyConfirmed && (
                  // ── Trial, decisions confirmed, settlement pending ──────
                  <div className="space-y-1 rounded border border-zinc-100 p-3">
                    <h3 className="text-sm font-semibold text-zinc-900">
                      Settlement pending
                    </h3>
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-600">Gross items total</span>
                      <span>{fmt(order.itemsTotalPaise)}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-600">
                        Deposit paid at checkout
                      </span>
                      <span>{fmt(order.totalPaise)}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-600">Trial settlement</span>
                      <span>
                        {fmt(Math.abs(settlementPaise))} (
                        {settlementType === "COLLECT"
                          ? "to collect"
                          : settlementType === "REFUND"
                          ? "refund due"
                          : "none"}
                        )
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
            <div className="flex justify-between pt-1 text-xs text-zinc-500">
              <span>Payment</span>
              <span>
                {order.paymentMode} · {order.paymentStatus}
              </span>
            </div>
          </div>

          <Separator />

          {/* ── Delivery address ──────────────────────────────────────────── */}
          <div>
            <h3 className="mb-1 text-sm font-semibold text-zinc-900">
              Delivering to
            </h3>
            <p className="text-sm text-zinc-700">
              {order.deliveryAddress.label}
            </p>
            <p className="text-xs text-zinc-500">
              {order.deliveryAddress.line1}
              {order.deliveryAddress.line2
                ? `, ${order.deliveryAddress.line2}`
                : ""}
              {", "}
              {order.deliveryAddress.city} - {order.deliveryAddress.pincode}
            </p>
          </div>

          <Separator />

          {/* ── Sub-orders (one per store) ────────────────────────────────── */}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-zinc-900">
              Stores ({order.subOrders.length})
            </h3>
            <div className="space-y-1.5">
              {order.subOrders.map((so) => (
                <div key={so.id} className="space-y-1.5">
                  {so.status === "PICKED_UP" && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-center">
                      <p className="text-sm font-semibold text-blue-900">
                        Delivery OTP
                      </p>
                      <p className="my-1 font-mono text-4xl font-bold tracking-widest text-blue-800">
                        {so.dropOtp ?? "—"}
                      </p>
                      <p className="text-xs text-blue-700">
                        Share this with your delivery rider to confirm delivery.
                      </p>
                    </div>
                  )}
                  <div className="flex items-center justify-between rounded border border-zinc-100 px-3 py-2 text-xs">
                    <div>
                      <p className="font-medium text-zinc-800">
                        {so.store.name}
                      </p>
                      <p className="text-zinc-500">📍 {so.store.pincode}</p>
                    </div>
                    <Badge variant="outline">{so.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── CTA buttons ─────────────────────────────────────────────────────── */}
      <div className="mt-6 flex gap-3">
        <Link href="/" className="flex-1">
          <Button variant="outline" className="w-full">
            Continue shopping
          </Button>
        </Link>
        <Link href="/orders" className="flex-1">
          <Button className="w-full">View all orders</Button>
        </Link>
      </div>
    </div>
  );
}
