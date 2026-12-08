import { AdminHeader, TableWrap, Td, Th } from "@/components/admin/ui";
import { Price } from "@/components/store/price";
import { demoCustomers, ordersFor, spendFor } from "@/modules/accounts/demo-customers";

export const metadata = { title: "Customers" };

export default function AdminCustomers() {
  return (
    <>
      <AdminHeader title="Customers" intro="Fictional sample customers. No real personal data." />
      <TableWrap caption="Customers">
        <thead><tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th right>Orders</Th><Th right>Paid spend</Th></tr></thead>
        <tbody>
          {demoCustomers.map((c) => (
            <tr key={c.id}>
              <Td className="font-medium">{c.name}</Td>
              <Td className="spec">{c.email}</Td>
              <Td className="capitalize">{c.role}</Td>
              <Td right className="tnum">{ordersFor(c.id).length}</Td>
              <Td right><Price paise={spendFor(c.id)} /></Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
