"use client";

/**
 * Shown only when the ROOT layout itself fails at runtime. Next.js 16.5 separately pre-renders its own built-in
 * `_global-error.html` at build time (no request, so no CSP nonce); that static file does NOT use this component, and its
 * framework scripts cannot run under the nonce policy (Day 40 limitation, confirmed Day 41; the policy is deliberately not
 * weakened for it). This component is the runtime boundary: it works with NO JavaScript (plain links, no `reset()` button),
 * relies on inline style attributes (allowed by `style-src-attr`) and shows no error detail (never a message or stack).
 */
export default function GlobalError() {
  return (
    <html lang="en-IN">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f5f2e9", color: "#16150f" }}>
        <main style={{ maxWidth: "32rem", padding: "2rem" }}>
          <h1 style={{ fontSize: "1.75rem", margin: "0 0 0.75rem" }}>Something went wrong on our side.</h1>
          <p style={{ margin: "0 0 1.5rem", lineHeight: 1.5 }}>The page could not be shown. Nothing you did caused this, and your cart and account are safe. Please try again in a moment.</p>
          {/* Plain links on purpose: this page is never hydrated, and next/link needs the client router. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={{ marginRight: "1.25rem" }}>Back to the shop</a>
          <a href="">Try this page again</a>
        </main>
      </body>
    </html>
  );
}
