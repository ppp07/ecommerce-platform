import { AdminHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/product-form";

export const metadata = { title: "New product" };

export default function NewProduct() {
  return (
    <>
      <AdminHeader title="New product" intro="Demo form. Nothing is saved." />
      <ProductForm />
    </>
  );
}
