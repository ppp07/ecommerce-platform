import { notFound } from "next/navigation";

import { AdminHeader, LinkBtn } from "@/components/admin/ui";
import { InventoryPanel } from "@/components/admin/inventory-panel";
import { ProductForm } from "@/components/admin/product-form";
import { ProductStatus } from "@/components/admin/product-status";
import { requirePermissionPage } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { updateProduct } from "@/modules/admin/actions";
import { getAdminProduct, listAdminCategories, recentMovements } from "@/modules/admin/queries";

export const metadata = { title: "Edit product" };

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function EditProduct({ params }: PageProps<"/admin/products/[id]/edit">) {
  const user = await requirePermissionPage("product:read");
  const { id } = await params;
  const [product, categories] = await Promise.all([getAdminProduct(id), listAdminCategories()]);
  if (!product) notFound();
  const movements = await recentMovements(product.id);
  const canWrite = can(user.role, "product:write");
  const rupees = (paise: number) => (paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2));

  return (
    <>
      <AdminHeader title={product.name} intro={`${product.sku}${canWrite ? "" : " · read-only for your role"}`}>
        {product.status === "PUBLISHED" && <LinkBtn href={`/products/${product.slug}`} variant="light">View on storefront</LinkBtn>}
      </AdminHeader>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <ProductForm
          readOnly={!canWrite}
          action={updateProduct.bind(null, product.id)}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          values={{
            name: product.name, slug: product.slug, sku: product.sku, brand: product.brand, categoryId: product.categoryId,
            tagline: product.tagline, description: product.description, highlights: product.highlights.join("\n"),
            price: rupees(product.pricePaise), compareAt: product.compareAtPaise ? rupees(product.compareAtPaise) : "",
            isNew: product.isNew, bestseller: product.bestseller,
            specs: product.specs.map((s) => `${s.label}: ${s.value}`).join("\n"),
            images: product.images.map((i) => `${i.src} | ${i.alt}`).join("\n"),
          }}
        />
        <div className="space-y-6">
          <ProductStatus productId={product.id} name={product.name} status={product.status} canPublish={can(user.role, "product:publish")} canArchive={can(user.role, "product:archive")} />
          {product.inventory && (
            <InventoryPanel
              productId={product.id}
              quantity={product.inventory.quantity}
              reserved={product.inventory.reserved}
              threshold={product.inventory.lowStockThreshold}
              movements={movements.map((m) => ({ id: m.id, delta: m.delta, quantityAfter: m.quantityAfter, reason: m.reason, note: m.note, createdAt: when.format(m.createdAt) }))}
            />
          )}
        </div>
      </div>
    </>
  );
}
