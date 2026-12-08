import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { devInboxAvailable, readOutbox } from "@/lib/email";

export const metadata: Metadata = { title: "Development inbox", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const linkOf = (text: string) => text.match(/https?:\/\/\S+/)?.[0];

/**
 * DEVELOPMENT ONLY. Lists the emails this machine "sent" (they are written to .data/outbox/ instead of being delivered)
 * so verification and password-reset links can be opened with one click. In a production build this route does not
 * exist (404), whatever else is configured, so tokens can never be listed on a deployed site.
 */
export default async function DevOutboxPage({ searchParams }: PageProps<"/dev/outbox">) {
  if (!devInboxAvailable()) notFound();
  const sp = await searchParams;
  const to = typeof sp.to === "string" ? sp.to.toLowerCase() : "";
  const all = await readOutbox();
  const mail = (to ? all.filter((m) => m.to.toLowerCase() === to) : all).slice(0, 30);
  return (
    <main className="container-wide mx-auto max-w-3xl py-12">
      <p role="note" className="rounded-(--radius-card) border-2 border-dashed border-ink bg-sand px-4 py-3 text-sm">
        <strong>DEVELOPMENT INBOX.</strong> Nothing here was delivered to a real mailbox. These messages exist only on this computer. Set <code>RESEND_API_KEY</code> and <code>EMAIL_FROM</code> to send real email.
      </p>
      <h1 className="display-lg mt-6 text-4xl">Development inbox</h1>
      <p className="mt-2 text-mute">
        {to ? <>Showing messages for <strong>{to}</strong>. <a className="underline" href="/dev/outbox">Show all</a>.</> : "Showing the 30 newest messages."} <a className="underline" href={to ? `/dev/outbox?to=${encodeURIComponent(to)}` : "/dev/outbox"}>Refresh</a>
      </p>
      {mail.length === 0 ? (
        <p className="mt-8">No messages yet. Register or request a verification email, then refresh.</p>
      ) : (
        <ul className="mt-8 space-y-6">
          {mail.map((m) => {
            const link = linkOf(m.text);
            return (
              <li key={m.file} className="rounded-(--radius-card) border border-ink bg-card p-5">
                <p className="text-sm text-mute">{new Date(m.createdAt).toLocaleString("en-IN")} · to {m.to}</p>
                <h2 className="mt-1 text-xl font-semibold">{m.subject}</h2>
                {link && <p className="mt-4"><a href={link} className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-ivory">Open the link in this email</a></p>}
                <details className="mt-4"><summary className="cursor-pointer text-sm underline">Show message text</summary><pre className="mt-2 whitespace-pre-wrap break-words text-sm">{m.text}</pre></details>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
