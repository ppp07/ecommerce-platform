import { AdminHeader, TableWrap, Td, Th } from "@/components/admin/ui";
import { collections } from "@/lib/collections";
import { getAllProducts } from "@/modules/catalog/queries";

export const metadata = { title: "Categories" };

export default async function AdminCategories() {
  const all = await getAllProducts();
  return (
    <>
      <AdminHeader title="Categories" intro="Collections shown in the storefront navigation (read-only demo)." />
      <TableWrap caption="Categories">
        <thead><tr><Th>Category</Th><Th>Slug</Th><Th right>Products</Th><Th right>Units in stock</Th></tr></thead>
        <tbody>
          {collections.map((c) => {
            const ps = all.filter((p) => p.collection === c.slug);
            return (
              <tr key={c.slug}>
                <Td><span className="mr-2 inline-block size-3 rounded-full align-middle" style={{ background: c.accent }} aria-hidden="true" /><span className="font-medium">{c.name}</span></Td>
                <Td className="spec">{c.slug}</Td>
                <Td right className="tnum">{ps.length}</Td>
                <Td right className="tnum">{ps.reduce((s, p) => s + p.stock, 0)}</Td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
    </>
  );
}
