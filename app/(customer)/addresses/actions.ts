"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getPincodeCoords } from "@/lib/addresses/pincode-coords";

type Fail = { ok: false; code: string; message: string };

// ════════════════════════════════════════════════════════════════════════════
// 1. CREATE address
// First address is always default; isDefault=true unsets all others.
// ════════════════════════════════════════════════════════════════════════════
export async function createAddress(input: {
  label: string;
  line1: string;
  line2?: string;
  city: string;
  pincode: string;
  state?: string;
  isDefault?: boolean;
}): Promise<{ ok: true; addressId: string } | Fail> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", message: "Please sign in" };

  const label = (input.label ?? "").trim();
  const line1 = (input.line1 ?? "").trim();
  const line2 = (input.line2 ?? "").trim();
  const city = (input.city ?? "").trim();
  const pincode = (input.pincode ?? "").trim();
  const state = (input.state ?? "").trim() || "Telangana";

  if (!label || !line1 || !city || !/^\d{6}$/.test(pincode)) {
    return {
      ok: false,
      code: "INVALID_INPUT",
      message: "Please check all required fields",
    };
  }

  // Address.lat / Address.lng are required; derive from pincode (falls back to
  // Hyderabad GPO centre when the pincode is not in the lookup table).
  const coords = getPincodeCoords(pincode);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const existingCount = await tx.address.count({
        where: { userId: user.id },
      });
      const makeDefault = input.isDefault === true || existingCount === 0;

      if (makeDefault) {
        await tx.address.updateMany({
          where: { userId: user.id, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          userId: user.id,
          label,
          line1,
          line2: line2 || null,
          city,
          pincode,
          state,
          country: "India",
          lat: coords.lat,
          lng: coords.lng,
          isDefault: makeDefault,
        },
      });
    });

    revalidatePath("/addresses");
    revalidatePath("/checkout");
    return { ok: true, addressId: created.id };
  } catch (e) {
    console.error("[CREATE_ADDRESS_ERROR]", e);
    return { ok: false, code: "CREATE_FAILED", message: "Could not save address" };
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 2. DELETE address
// Ownership-checked. Refuses if any Order references it.
// If the default is deleted, the newest remaining address is promoted.
// ════════════════════════════════════════════════════════════════════════════
export async function deleteAddress(
  addressId: string
): Promise<{ ok: true; wasDefault: boolean } | Fail> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", message: "Please sign in" };

  try {
    const address = await prisma.address.findFirst({
      where: { id: addressId, userId: user.id },
    });
    if (!address)
      return { ok: false, code: "NOT_FOUND", message: "Address not found" };

    const orderCount = await prisma.order.count({
      where: { deliveryAddressId: addressId },
    });
    if (orderCount > 0) {
      return {
        ok: false,
        code: "IN_USE",
        message: "This address is linked to past orders. It cannot be deleted.",
      };
    }

    const wasDefault = address.isDefault;

    await prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id: addressId } });

      if (wasDefault) {
        const next = await tx.address.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
        });
        if (next) {
          await tx.address.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
        }
      }
    });

    revalidatePath("/addresses");
    revalidatePath("/checkout");
    return { ok: true, wasDefault };
  } catch (e) {
    console.error("[DELETE_ADDRESS_ERROR]", e);
    return { ok: false, code: "DELETE_FAILED", message: "Could not delete address" };
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 3. SET DEFAULT address
// ════════════════════════════════════════════════════════════════════════════
export async function setDefaultAddress(
  addressId: string
): Promise<{ ok: true } | Fail> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", message: "Please sign in" };

  try {
    const address = await prisma.address.findFirst({
      where: { id: addressId, userId: user.id },
      select: { id: true },
    });
    if (!address)
      return { ok: false, code: "NOT_FOUND", message: "Address not found" };

    await prisma.$transaction([
      prisma.address.updateMany({
        where: { userId: user.id, isDefault: true },
        data: { isDefault: false },
      }),
      prisma.address.update({
        where: { id: addressId },
        data: { isDefault: true },
      }),
    ]);

    revalidatePath("/addresses");
    revalidatePath("/checkout");
    return { ok: true };
  } catch (e) {
    console.error("[SET_DEFAULT_ADDRESS_ERROR]", e);
    return { ok: false, code: "UPDATE_FAILED", message: "Could not update default address" };
  }
}
