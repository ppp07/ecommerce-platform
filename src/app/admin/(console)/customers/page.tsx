import { AdminHeader, TableWrap, Td, Th } from "@/components/admin/ui";
import { AccountStatusControl } from "@/components/admin/account-status-control";
import { requirePermissionPage } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const metadata = { title: "Customers" };
const fmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export default async function AdminCustomers() {
  const me = await requirePermissionPage("customer:read");
  const users = await getDb().user.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, name: true, email: true, role: true, status: true, emailVerified: true, createdAt: true, marketingConsent: true },
  });
  return (
    <>
      <AdminHeader title="Customers" intro={`${users.length} accounts (latest 200). Only admins can see this page.`} />
      <TableWrap caption="Customers">
        <thead><tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Email verified</Th><Th>Marketing</Th><Th>Joined</Th><Th>Status</Th><Th>Access</Th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <Td className="font-medium">{u.name}</Td>
              <Td className="spec break-all">{u.email}</Td>
              <Td className="capitalize">{u.role.toLowerCase()}</Td>
              <Td>{u.emailVerified ? "Yes" : "No"}</Td>
              <Td>{u.marketingConsent ? "Opted in" : "No"}</Td>
              <Td>{fmt.format(u.createdAt)}</Td>
              <Td>{u.status === "DISABLED" ? <span className="spec rounded-full bg-ink px-2.5 py-1 text-ivory">Disabled</span> : "Active"}</Td>
              <Td>{(me.role === "ADMIN") && <AccountStatusControl userId={u.id} label={u.email} status={u.status === "DISABLED" ? "DISABLED" : "ACTIVE"} isSelf={u.id === me.id} />}</Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
