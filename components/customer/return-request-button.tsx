"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { requestReturn } from "@/app/(customer)/orders/returns-actions";
import { Button } from "@/components/ui/button";

// Values mirror the Prisma ReturnReason enum. Hard-coded here because this is a
// client component and must not import @prisma/client at runtime.
const REASON_OPTIONS: { value: string; label: string }[] = [
  { value: "FITTING_ISSUE", label: "Size / fit doesn't work" },
  { value: "QUALITY_ISSUE", label: "Quality issue" },
  { value: "COLOR_MISMATCH", label: "Color doesn't match" },
  { value: "WRONG_ITEM", label: "Wrong item received" },
  { value: "DAMAGED_IN_TRANSIT", label: "Damaged in transit" },
  { value: "OTHER", label: "Other reason" },
];

type Props = { orderItemId: string; productTitle: string };

export function ReturnRequestButton({ orderItemId, productTitle }: Props) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState(REASON_OPTIONS[0]!.value);
  const [isPending, startTransition] = useTransition();

  function handleSubmit() {
    startTransition(async () => {
      const res = await requestReturn({ orderItemId, reason });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Return requested");
      setIsOpen(false);
      router.refresh();
    });
  }

  if (!isOpen) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setIsOpen(true)}
      >
        Request return
      </Button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
      <p className="text-xs font-semibold text-zinc-900">
        Return: {productTitle}
      </p>
      <div className="space-y-1">
        <label htmlFor={`reason-${orderItemId}`} className="text-xs">
          Reason:
        </label>
        <select
          id={`reason-${orderItemId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={isPending}
          className="h-9 w-full rounded-lg border border-input bg-white px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-50"
        >
          {REASON_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          onClick={handleSubmit}
          disabled={isPending}
        >
          {isPending ? "Submitting…" : "Submit request"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setIsOpen(false)}
          disabled={isPending}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
