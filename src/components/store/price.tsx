import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Price({ paise, className }: { paise: number; className?: string }) {
  return <span className={cn("font-mono tnum font-medium", className)}>{formatINR(paise)}</span>;
}
