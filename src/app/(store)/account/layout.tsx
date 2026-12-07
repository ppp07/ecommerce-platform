import { AccountNav } from "@/components/account/account-nav";
import { DemoNotice } from "@/components/page/page-header";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-wide grid gap-8 py-10 lg:grid-cols-[14rem_1fr] lg:py-14">
      <aside className="space-y-4">
        <AccountNav />
      </aside>
      <div className="min-w-0 space-y-6">
        <DemoNotice>Demo account with sample data. You are not signed in, and nothing here is stored or real. Authentication and order history arrive with the backend milestone.</DemoNotice>
        {children}
      </div>
    </div>
  );
}
