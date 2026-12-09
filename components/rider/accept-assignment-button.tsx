"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { acceptAssignment } from "@/app/(rider)/actions";
import { Button } from "@/components/ui/button";

const ERROR_MESSAGES: Record<string, string> = {
  NOT_RIDER: "You must be signed in as a rider.",
  NOT_FOUND: "Assignment not found.",
  NOT_OWNER: "This assignment is not yours.",
  ALREADY_ACCEPTED: "You already accepted this assignment.",
};

export function AcceptAssignmentButton({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleAccept() {
    startTransition(async () => {
      const res = await acceptAssignment(assignmentId);
      if (!res.ok) {
        toast.error(ERROR_MESSAGES[res.error] ?? "Could not accept. Try again.");
        return;
      }
      toast.success("Assignment accepted. Head to the store.");
      router.refresh();
    });
  }

  return (
    <Button type="button" size="sm" disabled={isPending} onClick={handleAccept}>
      {isPending ? "Accepting…" : "Accept assignment"}
    </Button>
  );
}
