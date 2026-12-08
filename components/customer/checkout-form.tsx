"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { placeOrder } from "@/app/(customer)/checkout/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils/cn";
import {
  computeTrialTotals,
  getTrialDepositPct,
  getTrialMaxItems,
} from "@/lib/trial/config";

const TRIAL_STORAGE_KEY = "draply_trial_selections";

// ── Types ─────────────────────────────────────────────────────────────────────
type AddressLite = {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  pincode: string;
  state: string;
  isDefault: boolean;
};

type SummaryLite = {
  subtotalPaise: number;
  itemCount: number;
  storeIds: string[];
};

type LineLite = {
  cartItemId: string;
  pricePaise: number;
  qty: number;
  isTrialEligible: boolean;
};

type Props = {
  addresses: AddressLite[];
  defaultAddressId: string | null;
  summary: SummaryLite;
  lines: LineLite[];
};

// ════════════════════════════════════════════════════════════════════════════
// CheckoutForm — unified Client Component
// Owns: address selection, payment mode, place-order stub button
// ════════════════════════════════════════════════════════════════════════════
export default function CheckoutForm({
  addresses,
  defaultAddressId,
  lines,
}: Props) {
  const router = useRouter();
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    defaultAddressId
  );
  const [paymentMode, setPaymentMode] = useState<"UPI" | "COD">("UPI");
  const [isPending, startTransition] = useTransition();

  // ── Trial selections carried over from the cart via sessionStorage ────────
  // Missing / corrupt storage => {} => every item non-trial (safe fallback).
  const [trialSelections, setTrialSelections] = useState<
    Record<string, boolean>
  >({});
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(TRIAL_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        setTrialSelections(parsed as Record<string, boolean>);
      }
    } catch {
      setTrialSelections({});
    }
  }, []);

  const depositPct = getTrialDepositPct();
  const maxTrialItems = getTrialMaxItems();

  // Only eligible lines can ever be trial; cap enforced the same way as the
  // server (the server re-validates and is the source of truth).
  const effectiveSelections = useMemo(() => {
    const out: Record<string, boolean> = {};
    let count = 0;
    for (const l of lines) {
      const on =
        l.isTrialEligible &&
        trialSelections[l.cartItemId] === true &&
        count < maxTrialItems;
      out[l.cartItemId] = on;
      if (on) count += 1;
    }
    return out;
  }, [lines, trialSelections, maxTrialItems]);

  const totals = useMemo(
    () =>
      computeTrialTotals(
        lines.map((l) => ({
          pricePaise: l.pricePaise,
          qty: l.qty,
          isTrialSelected: effectiveSelections[l.cartItemId] === true,
          isTrialEligible: l.isTrialEligible,
        })),
        depositPct
      ),
    [lines, effectiveSelections, depositPct]
  );

  // Empty-addresses guard (page-level branch should prevent this, but kept for safety)
  if (addresses.length === 0) {
    return <p className="text-sm text-zinc-500">No addresses available.</p>;
  }

  function handlePlaceOrder() {
    if (!selectedAddressId) {
      toast.error("Please select a delivery address");
      return;
    }
    startTransition(async () => {
      const result = await placeOrder({
        addressId: selectedAddressId,
        paymentMode,
        trialSelections: effectiveSelections,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      try {
        sessionStorage.removeItem(TRIAL_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      toast.success("Order placed successfully!");
      router.push(`/orders/${result.data.orderId}`);
    });
  }

  return (
    <div className="space-y-8">
      {/* ── Section 1: Delivery address ─────────────────────────────────────── */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-zinc-900">
          Delivery address
        </h2>
        <div className="space-y-3">
          {addresses.map((address) => {
            const isSelected = selectedAddressId === address.id;
            return (
              <button
                key={address.id}
                type="button"
                onClick={() => setSelectedAddressId(address.id)}
                className={cn(
                  "w-full rounded-lg border p-4 text-left transition-all",
                  isSelected
                    ? "border-rose-500 bg-rose-50 ring-2 ring-rose-500"
                    : "border-zinc-200 hover:border-zinc-400"
                )}
              >
                {/* Top row: label badge + default badge + selected pill */}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="capitalize">
                    {address.label}
                  </Badge>
                  {address.isDefault && (
                    <Badge
                      variant="outline"
                      className="border-emerald-300 text-emerald-700"
                    >
                      Default
                    </Badge>
                  )}
                  {isSelected && (
                    <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Selected
                    </span>
                  )}
                </div>

                {/* Address lines */}
                <p className="mt-2 text-sm font-medium text-zinc-900">
                  {address.line1}
                </p>
                {address.line2 && (
                  <p className="text-sm text-zinc-700">{address.line2}</p>
                )}
                {address.landmark && (
                  <p className="text-xs italic text-zinc-500">
                    Near {address.landmark}
                  </p>
                )}
                <p className="text-sm text-zinc-600">
                  {address.city} - {address.pincode}, {address.state}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <Separator />

      {/* ── Section 2: Payment mode ──────────────────────────────────────────── */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-zinc-900">
          Payment method
        </h2>
        <RadioGroup
          value={paymentMode}
          onValueChange={(v: string) =>
            setPaymentMode(v as "UPI" | "COD")
          }
          className="grid gap-3 sm:grid-cols-2"
        >
          {/* ── UPI option ───────────────────────────────────────────────── */}
          <Label
            htmlFor="pm-upi"
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-all",
              paymentMode === "UPI"
                ? "border-rose-500 bg-rose-50 ring-2 ring-rose-500"
                : "border-zinc-200 hover:border-zinc-400"
            )}
          >
            <RadioGroupItem value="UPI" id="pm-upi" className="mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold text-zinc-900">UPI</p>
              <p className="text-xs text-zinc-500">
                Pay instantly via UPI app
              </p>
              <Badge variant="secondary" className="mt-2 text-[10px]">
                MOCK — auto-authorized
              </Badge>
            </div>
            <span className="text-2xl leading-none">📱</span>
          </Label>

          {/* ── COD option ───────────────────────────────────────────────── */}
          <Label
            htmlFor="pm-cod"
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-all",
              paymentMode === "COD"
                ? "border-rose-500 bg-rose-50 ring-2 ring-rose-500"
                : "border-zinc-200 hover:border-zinc-400"
            )}
          >
            <RadioGroupItem value="COD" id="pm-cod" className="mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold text-zinc-900">Cash on Delivery</p>
              <p className="text-xs text-zinc-500">
                Pay when items are delivered
              </p>
              <Badge variant="secondary" className="mt-2 text-[10px]">
                MOCK
              </Badge>
            </div>
            <span className="text-2xl leading-none">💵</span>
          </Label>
        </RadioGroup>
      </section>

      {/* ── Section 3: Place-order button ───────────────────────────────────── */}
      <div className="space-y-3">
        {totals.hasAnyTrial && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
            You have {totals.trialItemCount} trial item
            {totals.trialItemCount !== 1 ? "s" : ""}. You&apos;ll pay ₹
            {(totals.depositPaise / 100).toLocaleString("en-IN")} now as a
            deposit. Pending ₹
            {(totals.pendingLiabilityPaise / 100).toLocaleString("en-IN")} will
            be settled after your 15-minute trial.
          </div>
        )}
        <Button
          className="h-12 w-full text-base"
          disabled={!selectedAddressId || isPending}
          onClick={handlePlaceOrder}
        >
          {isPending
            ? "Placing order…"
            : `Place order · ₹${(totals.depositPaise / 100).toLocaleString(
                "en-IN"
              )}`}
        </Button>

      </div>
    </div>
  );
}
