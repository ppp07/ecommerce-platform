import { notFound } from "next/navigation";

import { AdminHeader, LinkBtn } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/product-form";
import { getAllProducts, getProductById } from "@/modules/catalog/queries";

export const dynamicParams = false;
export const generateStaticParams = async () => (await getAllProducts()).map((p) => ({ id: p.id }));

export default async function EditProduct({ params }: PageProps<"/admin/products/[id]/edit">) {
  const { id } = await params;
  const product = await getProductById(id);
  if (!product) notFound();
  return (
    <>
      <AdminHeader title={`Edit: ${product.name}`} intro={`${product.sku} · changes would update the storefront listing`}>
        <LinkBtn href={`/products/${product.slug}`} variant="light">View on storefront</LinkBtn>
      </AdminHeader>
      <ProductForm product={product} />
    </>
  );
}
