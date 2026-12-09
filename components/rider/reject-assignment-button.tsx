"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { rejectAssignment } from "@/app/(rider)/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

const ERROR_MESSAGES: Record<string, string> = {
  NOT_RIDER: "You must be signed in as a rider.",
  NOT_FOUND: "Assignment not found.",
  NOT_OWNER: "This assignment is not yours.",
  CANNOT_REJECT:
    "This order has already been picked up and can no longer be rejected.",
};

type Props = { assignmentId: string; subOrderShortId: string };

export function RejectAssignmentButton({
  assignmentId,
  subOrderShortId,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleDecline() {
    startTransition(async () => {
      const res = await rejectAssignment(assignmentId, reason);
      if (!res.ok) {
        toast.error(ERROR_MESSAGES[res.error] ?? "Could not reject. Try again.");
        return;
      }
      toast.success("Assignment declined.");
      toast.info(
        res.reassigned
          ? "Reassigned to another rider."
          : "No other rider available yet."
      );
      setOpen(false);
      setReason("");
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
      >
        Can&apos;t take this
      </Button>

      <Dialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline this delivery?</DialogTitle>
            <DialogDescription>
              We&apos;ll offer order {subOrderShortId}… to another rider.
            </DialogDescription>
          </DialogHeader>

          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 200))}
            maxLength={200}
            disabled={isPending}
            placeholder="Reason (optional) — e.g., too far, bike issue"
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={handleDecline}
            >
              {isPending ? "Declining…" : "Decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
