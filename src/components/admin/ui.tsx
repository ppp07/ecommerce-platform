import Link from "next/link";

import { cn } from "@/lib/utils";

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn("rounded-xl border border-line bg-card p-5", className)} {...p} />;

export function AdminHeader({ title, children, intro }: { title: string; intro?: string; children?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
        {intro && <p className="mt-1 text-mute">{intro}</p>}
      </div>
      {children}
    </header>
  );
}

export function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card>
      <p className="spec text-mute">{label}</p>
      <p className="mt-2 font-display text-3xl font-bold tracking-tight tnum">{value}</p>
      {note && <p className="spec mt-1 text-mute">{note}</p>}
    </Card>
  );
}

export const LinkBtn = ({ href, children, variant = "dark" }: { href: string; children: React.ReactNode; variant?: "dark" | "light" }) => (
  <Link href={href} className={cn("inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium", variant === "dark" ? "bg-ink text-ivory hover:bg-[#2c2c2c]" : "border border-ink hover:bg-ink hover:text-ivory")}>{children}</Link>
);

export const TableWrap = ({ children, caption }: { children: React.ReactNode; caption: string }) => (
  <div className="relative overflow-x-auto rounded-xl border border-line bg-card">
    <table className="w-full min-w-[40rem] text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  </div>
);
export const Th = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => <th scope="col" className={cn("spec border-b border-line px-4 py-3 font-normal text-mute", right && "text-right")}>{children}</th>;
export const Td = ({ children, right, className }: { children?: React.ReactNode; right?: boolean; className?: string }) => <td className={cn("border-b border-line px-4 py-3 align-middle", right && "text-right", className)}>{children}</td>;
