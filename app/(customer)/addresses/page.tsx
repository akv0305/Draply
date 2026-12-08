import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { Card } from "@/components/ui/card";
import AddressListItem from "@/components/customer/address-list-item";
import AddressForm from "@/components/customer/address-form";

export const dynamic = "force-dynamic";

// ════════════════════════════════════════════════════════════════════════════
// Addresses page — Server Component
// ════════════════════════════════════════════════════════════════════════════
export default async function AddressesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/addresses");

  const addresses = await prisma.address.findMany({
    where: { userId: user.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6">
      <Link href="/" className="text-sm text-rose-600 hover:underline">
        ← Home
      </Link>

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold">Your addresses</h1>
        <p className="text-sm text-muted-foreground">
          {addresses.length} saved address{addresses.length !== 1 ? "es" : ""}
        </p>
      </div>

      {/* ── List ─────────────────────────────────────────────────────────── */}
      {addresses.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          No addresses yet. Add one below to start ordering.
        </Card>
      ) : (
        <div className="space-y-3">
          {addresses.map((a) => (
            <AddressListItem
              key={a.id}
              address={{
                id: a.id,
                label: a.label,
                line1: a.line1,
                line2: a.line2,
                city: a.city,
                pincode: a.pincode,
                state: a.state,
                isDefault: a.isDefault,
              }}
            />
          ))}
        </div>
      )}

      {/* ── Add new ──────────────────────────────────────────────────────── */}
      <div className="border-t pt-4">
        <h2 className="mb-3 text-lg font-semibold">Add a new address</h2>
        <AddressForm />
      </div>
    </div>
  );
}
