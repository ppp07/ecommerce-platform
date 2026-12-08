import Image from "next/image";
import Link from "next/link";

import { AdminHeader, LinkBtn, TableWrap, Td, Th } from "@/components/admin/ui";
import { StatusPill } from "@/components/admin/product-status";
import { Price } from "@/components/store/price";
import { can } from "@/lib/permissions";
import { requirePermissionPage } from "@/lib/auth/session";
import { listAdminProducts } from "@/modules/admin/queries";

export const metadata = { title: "Products" };

const tabs = [["", "All"], ["PUBLISHED", "Published"], ["DRAFT", "Drafts"], ["ARCHIVED", "Archived"]] as const;

export default async function AdminProducts({ searchParams }: PageProps<"/admin/products">) {
  const user = await requirePermissionPage("product:read");
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const low = sp.stock === "low";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const list = await listAdminProducts({ status, low, q });
  return (
    <>
      <AdminHeader title="Products" intro={`${list.length} ${low ? "low-stock " : ""}products`}>
        <div className="flex flex-wrap gap-2">
          <LinkBtn href={low ? `/admin/products?status=${status}` : `/admin/products?status=${status}&stock=low`} variant="light">{low ? "Show all stock" : "Low stock only"}</LinkBtn>
          {can(user.role, "product:write") && <LinkBtn href="/admin/products/new">New product</LinkBtn>}
        </div>
      </AdminHeader>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Product status" className="flex flex-wrap gap-1">
          {tabs.map(([v, l]) => (
            <Link key={v} href={v ? `/admin/products?status=${v}` : "/admin/products"} aria-current={status === v ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm ${status === v ? "bg-ink text-ivory" : "border border-line hover:bg-sand"}`}>{l}</Link>
          ))}
        </nav>
        <form role="search" className="flex gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="sr-only" htmlFor="pq">Search products</label>
          <input id="pq" name="q" defaultValue={q} placeholder="Name or SKU…" autoComplete="off" className="min-h-11 rounded-full border border-ink/40 bg-white px-4 text-sm" />
          <button className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 text-sm hover:bg-ink hover:text-ivory">Search</button>
        </form>
      </div>
      <TableWrap caption="Products">
        <thead><tr><Th>Product</Th><Th>Category</Th><Th right>Price</Th><Th right>Available</Th><Th>Status</Th><Th right><span className="sr-only">Actions</span></Th></tr></thead>
        <tbody>
          {list.map((p) => {
            const avail = p.inventory ? p.inventory.quantity - p.inventory.reserved : 0;
            const lowStock = p.inventory ? avail <= p.inventory.lowStockThreshold : true;
            return (
              <tr key={p.id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-sand">{p.images[0] && <Image src={p.images[0].src} alt="" fill sizes="48px" className="object-contain p-1" />}</span>
                    <span className="min-w-0"><Link href={`/admin/products/${p.id}/edit`} className="font-medium underline-offset-4 hover:underline">{p.name}</Link><span className="spec block text-mute">{p.sku} · {p.brand}</span></span>
                  </div>
                </Td>
                <Td>{p.category.name}</Td>
                <Td right><Price paise={p.pricePaise} /></Td>
                <Td right className={`tnum ${avail <= 0 ? "font-medium text-coral-deep" : lowStock ? "font-medium" : ""}`}>{avail}{avail <= 0 ? " · out" : lowStock ? " · low" : ""}</Td>
                <Td><StatusPill status={p.status} /></Td>
                <Td right><Link href={`/admin/products/${p.id}/edit`} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm hover:bg-sand">{can(user.role, "product:write") ? "Edit" : "View"}</Link></Td>
              </tr>
            );
          })}
          {list.length === 0 && <tr><Td className="text-mute">No products match.</Td></tr>}
        </tbody>
      </TableWrap>
    </>
  );
}
