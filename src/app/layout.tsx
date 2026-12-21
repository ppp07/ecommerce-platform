import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";

import { getEnv } from "@/lib/env";

import "./globals.css";

const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});
const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "APORIA — Never stop questioning the ordinary", template: "%s — APORIA" },
  description:
    "A curated technology and lifestyle gadget store for India: audio, desk setup, gaming, photography and everyday tech.",
  metadataBase: new URL(getEnv().siteUrl),
  robots: { index: false, follow: false }, // flip when the real catalogue launches
};

export const viewport: Viewport = { themeColor: "#f5f2e9" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Every page, including the 404, renders per request: the Content-Security-Policy nonce (src/proxy.ts) can only be
  // stamped on scripts while a request is being rendered. A pre-rendered page would ship scripts the browser blocks.
  await connection();
  return (
    <html lang="en-IN" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body className="flex min-h-dvh flex-col antialiased">{children}</body>
    </html>
  );
}
