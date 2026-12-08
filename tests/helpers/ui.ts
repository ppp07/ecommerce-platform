import { expect, type Locator, type Page } from "@playwright/test";

/** A click before React hydrates the page is silently ignored; wait until the element has its handlers. */
export const hydrated = (el: Locator) =>
  expect.poll(() => el.evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps"))), { message: `not hydrated: ${el}`, timeout: 15_000 }).toBe(true);

/**
 * Waits until the signed-in cart/wishlist has been loaded from the server. Until then a click is kept in the
 * guest copy and merged a moment later (nothing is lost), so tests that capture the account's own request wait for this.
 * Does nothing for a visitor without a session cookie (guests never become "ready").
 */
export async function accountReady(page: Page) {
  const signedIn = (await page.context().cookies()).some((c) => c.name.includes("session_token"));
  if (signedIn) await page.locator("html[data-account-ready]").waitFor({ state: "attached", timeout: 15_000 });
}
