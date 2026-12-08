"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createAddress } from "@/app/(customer)/addresses/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_STATE = "Telangana";

export default function AddressForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [label, setLabel] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [state, setState] = useState(DEFAULT_STATE);
  const [isDefault, setIsDefault] = useState(false);

  function reset() {
    setLabel("");
    setLine1("");
    setLine2("");
    setCity("");
    setPincode("");
    setState(DEFAULT_STATE);
    setIsDefault(false);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createAddress({
        label,
        line1,
        line2: line2 || undefined,
        city,
        pincode,
        state: state || undefined,
        isDefault,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Address saved");
      reset();
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Home"
          aria-label="Label"
          required
        />
        <Input
          value={line1}
          onChange={(e) => setLine1(e.target.value)}
          placeholder="Flat / House no, Street"
          aria-label="Address line 1"
          required
        />
        <Input
          value={line2}
          onChange={(e) => setLine2(e.target.value)}
          placeholder="Area, Landmark (optional)"
          aria-label="Address line 2"
        />
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Hyderabad"
          aria-label="City"
          required
        />
        <Input
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
          placeholder="500001"
          aria-label="Pincode"
          maxLength={6}
          inputMode="numeric"
          required
        />
        <Input
          value={state}
          onChange={(e) => setState(e.target.value)}
          placeholder="Telangana"
          aria-label="State"
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
          className="h-4 w-4 accent-rose-600"
        />
        Set as default address
      </label>

      <Button type="submit" disabled={isPending} className="w-full md:w-auto">
        {isPending ? "Saving…" : "Save address"}
      </Button>
    </form>
  );
}
