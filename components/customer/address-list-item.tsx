"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  deleteAddress,
  setDefaultAddress,
} from "@/app/(customer)/addresses/actions";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type Props = {
  address: {
    id: string;
    label: string;
    line1: string;
    line2: string | null;
    city: string;
    pincode: string;
    state: string;
    isDefault: boolean;
  };
};

export default function AddressListItem({ address }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleSetDefault() {
    startTransition(async () => {
      const res = await setDefaultAddress(address.id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Default address updated");
      router.refresh();
    });
  }

  function handleDelete() {
    if (!window.confirm("Delete this address?")) return;
    startTransition(async () => {
      const res = await deleteAddress(address.id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Address deleted");
      router.refresh();
    });
  }

  return (
    <Card className="space-y-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-semibold">{address.label}</span>
          {address.isDefault && (
            <Badge className="border-rose-200 bg-rose-100 text-rose-700">
              Default
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-3">
          {!address.isDefault && (
            <button
              type="button"
              onClick={handleSetDefault}
              disabled={isPending}
              className="text-xs text-rose-600 hover:underline disabled:opacity-50"
            >
              Set as default
            </button>
          )}
          <button
            type="button"
            onClick={handleDelete}
            disabled={isPending}
            className="text-xs text-red-600 hover:underline disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>

      <div className="text-sm text-muted-foreground">
        <p>
          {address.line1}
          {address.line2 ? `, ${address.line2}` : ""}
        </p>
        <p>
          {address.city} · {address.state} {address.pincode}
        </p>
      </div>
    </Card>
  );
}
