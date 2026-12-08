import type { Email } from "./index";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, cta: { label: string; url: string }, footer: string) {
  return `<!doctype html><html><body style="margin:0;background:#F5F2E9;font-family:Helvetica,Arial,sans-serif;color:#171717">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="font-weight:800;font-size:22px;letter-spacing:-0.02em;margin:0 0 24px">APORIA</p>
<h1 style="font-size:24px;line-height:1.2;margin:0 0 12px">${esc(title)}</h1>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${body}</p>
<p style="margin:0 0 24px"><a href="${esc(cta.url)}" style="display:inline-block;background:#E7F044;color:#171717;font-weight:600;padding:14px 24px;border-radius:999px;text-decoration:none">${esc(cta.label)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#555;margin:0 0 8px">Or paste this link into your browser:<br>${esc(cta.url)}</p>
<p style="font-size:13px;line-height:1.5;color:#555;margin:0">${footer}</p>
</div></body></html>`;
}

export function verificationEmail(to: string, name: string, url: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: "Verify your APORIA email address",
    html: layout(`Verify your email, ${first}`, "Confirm this address to place orders. The link works for 24 hours and only once.", { label: "Verify email", url }, "If you did not create an APORIA account, ignore this message. APORIA is a demonstration store: no real products are sold."),
    text: `Hi ${first},\n\nConfirm your email address to place orders (link valid for 24 hours):\n${url}\n\nIf you did not create an APORIA account, ignore this message.`,
  };
}

export function resetPasswordEmail(to: string, name: string, url: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: "Reset your APORIA password",
    html: layout(`Reset your password, ${first}`, "Use the button to choose a new password. The link works for 1 hour and only once. Resetting signs you out everywhere else.", { label: "Choose a new password", url }, "If you did not ask for this, you can ignore this message; your password has not changed."),
    text: `Hi ${first},\n\nChoose a new password (link valid for 1 hour):\n${url}\n\nIf you did not ask for this, ignore this message; your password has not changed.`,
  };
}
