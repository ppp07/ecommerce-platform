import Link from "next/link";

import { AdminHeader, LinkBtn, TableWrap, Td, Th } from "@/components/admin/ui";
import { DeleteProductButton } from "@/components/admin/delete-product-button";
import { Price } from "@/components/store/price";
import { ProductVisual } from "@/components/store/product-visual";
import { getCollection } from "@/lib/collections";
import { getAllProducts } from "@/modules/catalog/queries";
import { productBg } from "@/lib/renders";

export const metadata = { title: "Products" };

export default async function AdminProducts({ searchParams }: PageProps<"/admin/products">) {
  const sp = await searchParams;
  const lowOnly = sp.stock === "low";
  const list = (await getAllProducts()).filter((p) => !lowOnly || p.stock <= 5);
  return (
    <>
      <AdminHeader title="Products" intro={`${list.length} ${lowOnly ? "low-stock " : ""}products (sample data)`}>
        <div className="flex gap-2">
          <LinkBtn href={lowOnly ? "/admin/products" : "/admin/products?stock=low"} variant="light">{lowOnly ? "Show all" : "Low stock only"}</LinkBtn>
          <LinkBtn href="/admin/products/new">New product</LinkBtn>
        </div>
      </AdminHeader>
      <TableWrap caption="Products">
        <thead><tr><Th>Product</Th><Th>Category</Th><Th right>Price</Th><Th right>Stock</Th><Th>Status</Th><Th right><span className="sr-only">Actions</span></Th></tr></thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id}>
              <Td>
                <div className="flex items-center gap-3">
                  <span className="relative size-12 shrink-0 rounded-md p-1.5" style={{ background: productBg(p) }}><ProductVisual product={p} sizes="48px" /></span>
                  <span><Link href={`/admin/products/${p.id}/edit`} className="font-medium underline-offset-4 hover:underline">{p.name}</Link><span className="spec block text-mute">{p.sku} · {p.brand}</span></span>
                </div>
              </Td>
              <Td>{getCollection(p.collection)?.name}</Td>
              <Td right><Price paise={p.pricePaise} /></Td>
              <Td right className="tnum">{p.stock}</Td>
              <Td><span className={`spec rounded-full px-2.5 py-1 ${p.stock === 0 ? "bg-ink text-ivory" : p.stock <= 5 ? "bg-butter text-ink" : "bg-lime text-ink"}`}>{p.stock === 0 ? "Sold out" : p.stock <= 5 ? "Low stock" : "Active"}</span></Td>
              <Td right><div className="flex justify-end"><Link href={`/admin/products/${p.id}/edit`} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm hover:bg-sand">Edit</Link><DeleteProductButton name={p.name} /></div></Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
