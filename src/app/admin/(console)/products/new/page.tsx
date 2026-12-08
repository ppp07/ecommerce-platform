import { AdminHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/product-form";
import { requirePermissionPage } from "@/lib/auth/session";
import { createProduct } from "@/modules/admin/actions";
import { listAdminCategories } from "@/modules/admin/queries";

export const metadata = { title: "New product" };

export default async function NewProduct() {
  await requirePermissionPage("product:write");
  const categories = await listAdminCategories();
  return (
    <>
      <AdminHeader title="New product" intro="Saved as a draft. Publish it once it has images and stock." />
      <ProductForm create action={createProduct} categories={categories.map((c) => ({ id: c.id, name: c.name }))} />
    </>
  );
}
