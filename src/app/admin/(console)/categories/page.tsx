import Link from "next/link";

import { AdminHeader, TableWrap, Td, Th } from "@/components/admin/ui";
import { CategoryForm } from "@/components/admin/category-form";
import { requirePermissionPage } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { listAdminCategories } from "@/modules/admin/queries";

export const metadata = { title: "Categories" };

export default async function AdminCategories({ searchParams }: PageProps<"/admin/categories">) {
  const user = await requirePermissionPage("product:read");
  const sp = await searchParams;
  const cats = await listAdminCategories();
  const canWrite = can(user.role, "category:write");
  const editing = typeof sp.edit === "string" ? cats.find((c) => c.id === sp.edit) : undefined;
  return (
    <>
      <AdminHeader title="Categories" intro="Groups that products belong to. The built-in collections keep their artwork; new categories appear on their own collection page." />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <TableWrap caption="Categories">
          <thead><tr><Th>Category</Th><Th>Slug</Th><Th right>Order</Th><Th right>Products</Th><Th right><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c.id}>
                <Td><span className="font-medium">{c.name}</span></Td>
                <Td className="spec">{c.slug}</Td>
                <Td right className="tnum">{c.sortOrder}</Td>
                <Td right className="tnum">{c._count.products}</Td>
                <Td right>{canWrite && <Link href={`/admin/categories?edit=${c.id}`} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm hover:bg-sand">Edit</Link>}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        {canWrite && <CategoryForm key={editing?.id ?? "new"} category={editing} locked={Boolean(editing && editing._count.products > 0)} />}
      </div>
    </>
  );
}
