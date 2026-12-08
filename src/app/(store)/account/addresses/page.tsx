import type { Metadata } from "next";

import { AddressBook } from "@/components/account/account-forms";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const metadata: Metadata = { title: "Addresses" };

export default async function AddressesPage() {
  const user = await requireUser("/account/addresses");
  // Scoped by the session user: another customer's addresses can never be listed here.
  const rows = await getDb().address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  return (
    <>
      <h1 className="display-lg text-display-lg">Addresses</h1>
      <AddressBook addresses={rows.map((a) => ({ id: a.id, label: a.label, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark, city: a.city, state: a.state, pincode: a.pincode, isDefault: a.isDefault }))} />
    </>
  );
}
