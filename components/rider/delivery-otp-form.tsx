"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { confirmDeliveryWithOtp } from "@/app/(rider)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ERROR_MESSAGES: Record<string, string> = {
  NOT_RIDER: "You must be signed in as a rider.",
  NOT_FOUND: "Assignment not found.",
  NOT_OWNER: "This assignment is not yours.",
  INVALID_STATE: "This order is not ready for delivery confirmation.",
  INVALID_OTP: "Wrong delivery OTP. Ask the customer to re-check.",
};

type Props = { assignmentId: string; subOrderShortId: string };

export function DeliveryOtpForm({ assignmentId, subOrderShortId }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [otp, setOtp] = useState("");
  const [isPending, startTransition] = useTransition();

  const valid = /^\d{4,6}$/.test(otp);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid) return;
    startTransition(async () => {
      const res = await confirmDeliveryWithOtp(assignmentId, otp);
      if (!res.ok) {
        toast.error(
          ERROR_MESSAGES[res.error] ?? "Could not confirm delivery. Try again."
        );
        return;
      }
      toast.success("Delivered! Great job.");
      if (res.orderDelivered) toast.info("Order fully delivered.");
      setOtp("");
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        Enter delivery OTP
      </Button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full space-y-2 rounded-lg border bg-blue-50 p-3"
    >
      <p className="text-xs font-semibold text-blue-900">
        Delivery OTP for {subOrderShortId}…
      </p>
      <Input
        type="text"
        inputMode="numeric"
        maxLength={6}
        autoComplete="off"
        placeholder="4-digit OTP"
        value={otp}
        disabled={isPending}
        onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className="bg-white text-center font-mono text-lg tracking-widest"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!valid || isPending}>
          {isPending ? "Checking…" : "Confirm delivery"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={isPending}
          onClick={() => {
            setOpen(false);
            setOtp("");
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
