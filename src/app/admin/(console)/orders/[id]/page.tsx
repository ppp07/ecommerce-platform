import { notFound } from "next/navigation";

import { OrderDetail } from "@/components/account/order-detail";
import { OrderStatusControl } from "@/components/admin/order-status-control";
import { AdminHeader, Card } from "@/components/admin/ui";
import { requirePermissionPage } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { can } from "@/lib/permissions";
import { orderInclude } from "@/modules/orders/server";

export const metadata = { title: "Order" };

export default async function AdminOrder({ params }: PageProps<"/admin/orders/[id]">) {
  const user = await requirePermissionPage("order:read");
  const { id } = await params;
  const order = await getDb().order.findUnique({ where: { id }, include: orderInclude });
  if (!order) notFound();
  return (
    <>
      <AdminHeader title={`Order ${order.number}`} intro={`${order.contactEmail} · test order, no payment collected`} />
      <div className="grid gap-6 xl:grid-cols-[1.8fr_1fr]">
        <Card><OrderDetail order={order} /></Card>
        <Card className="h-fit"><OrderStatusControl orderId={order.id} number={order.number} status={order.status} canUpdate={can(user.role, "order:update")} /></Card>
      </div>
    </>
  );
}
