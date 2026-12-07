import { cn } from "@/lib/utils";
import type { FulfilmentStatus, PaymentStatus } from "@/modules/orders/types";

const STATUS_STYLE: Record<FulfilmentStatus, string> = {
  pending: "bg-sand text-ink",
  processing: "bg-butter text-ink",
  shipped: "bg-[#c9d8e8] text-ink",
  delivered: "bg-lime text-ink",
  cancelled: "bg-ink text-ivory",
  returned: "bg-ink text-ivory",
};
const PAY_STYLE: Record<PaymentStatus, string> = {
  unpaid: "bg-sand text-ink",
  authorized: "bg-sand text-ink",
  paid: "bg-lime text-ink",
  failed: "bg-coral text-ink",
  refunded: "bg-ink text-ivory",
  partially_refunded: "bg-ink text-ivory",
};

export const StatusBadge = ({ status }: { status: FulfilmentStatus }) => (
  <span className={cn("spec inline-block rounded-full px-2.5 py-1 capitalize", STATUS_STYLE[status])}>{status}</span>
);
export const PaymentBadge = ({ status }: { status: PaymentStatus }) => (
  <span className={cn("spec inline-block rounded-full px-2.5 py-1", PAY_STYLE[status])}>{status.replace("_", " ")}</span>
);

const STEPS: FulfilmentStatus[] = ["pending", "processing", "shipped", "delivered"];

export function OrderTimeline({ status }: { status: FulfilmentStatus }) {
  if (status === "cancelled" || status === "returned") return <p className="spec">This order was {status}.</p>;
  const at = STEPS.indexOf(status);
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Order progress">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined} className={cn("spec rounded-full border px-3 py-1.5 capitalize", i <= at ? "border-ink bg-ink text-ivory" : "border-line text-mute")}>{s}</li>
      ))}
    </ol>
  );
}
