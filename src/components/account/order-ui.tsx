import { cn } from "@/lib/utils";
import { ORDER_STATUSES, type OrderStatusName } from "@/modules/orders/transitions";

const STATUS_STYLE: Record<OrderStatusName, string> = {
  PENDING: "bg-sand text-ink",
  PROCESSING: "bg-butter text-ink",
  SHIPPED: "bg-[#c9d8e8] text-ink",
  DELIVERED: "bg-lime text-ink",
  CANCELLED: "bg-ink text-ivory",
};

export const StatusBadge = ({ status }: { status: OrderStatusName }) => (
  <span className={cn("spec inline-block rounded-full px-2.5 py-1 capitalize", STATUS_STYLE[status])}>{status.toLowerCase()}</span>
);

/** Payment is always a test: this badge exists so no screen can imply money was collected. */
export const TestPaymentBadge = () => <span className="spec inline-block rounded-full border border-ink px-2.5 py-1">Test order · no payment taken</span>;

const STEPS = ORDER_STATUSES.filter((s) => s !== "CANCELLED");

export function OrderTimeline({ status }: { status: OrderStatusName }) {
  if (status === "CANCELLED") return <p className="spec">This order was cancelled.</p>;
  const at = STEPS.indexOf(status);
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Order progress">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined} className={cn("spec rounded-full border px-3 py-1.5 capitalize", i <= at ? "border-ink bg-ink text-ivory" : "border-line text-mute")}>{s.toLowerCase()}</li>
      ))}
    </ol>
  );
}
