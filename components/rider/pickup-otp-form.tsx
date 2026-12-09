"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { confirmPickupWithOtp } from "@/app/(rider)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ERROR_MESSAGES: Record<string, string> = {
  NOT_RIDER: "You must be signed in as a rider.",
  NOT_FOUND: "Assignment not found.",
  NOT_OWNER: "This assignment is not yours.",
  NOT_ACCEPTED: "Accept this assignment before pickup.",
  INVALID_STATE: "This order is not ready for pickup yet.",
  INVALID_OTP: "Wrong pickup OTP. Ask the merchant to re-check.",
};

type Props = { assignmentId: string; subOrderShortId: string };

export function PickupOtpForm({ assignmentId, subOrderShortId }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [otp, setOtp] = useState("");
  const [isPending, startTransition] = useTransition();

  const valid = /^\d{4,6}$/.test(otp);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid) return;
    startTransition(async () => {
      const res = await confirmPickupWithOtp(assignmentId, otp);
      if (!res.ok) {
        toast.error(
          ERROR_MESSAGES[res.error] ?? "Could not confirm pickup. Try again."
        );
        return;
      }
      toast.success("Pickup confirmed. Head to the customer.");
      setOtp("");
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        Enter pickup OTP
      </Button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full space-y-2 rounded-lg border bg-amber-50 p-3"
    >
      <p className="text-xs font-semibold text-amber-900">
        Pickup OTP for {subOrderShortId}…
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
          {isPending ? "Checking…" : "Confirm pickup"}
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
