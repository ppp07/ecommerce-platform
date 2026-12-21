import { StoreSync } from "@/components/store/store-sync";
import { CatalogueProvider } from "@/components/store/catalogue-provider";
import { CustomCursor } from "@/components/motion/custom-cursor";
import { Providers } from "@/components/motion/providers";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

import { getNonce } from "@/lib/security/nonce";
import { getAllProducts } from "@/modules/catalog/queries";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [products, nonce] = await Promise.all([getAllProducts(), getNonce()]);
  return (
    <CatalogueProvider products={products}>
    <Providers nonce={nonce}>
      <a
        href="#main"
        className="sr-only z-[80] rounded-full bg-lime px-5 py-3 font-medium text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <CustomCursor />
      <StoreSync />
    </Providers>
    </CatalogueProvider>
  );
}
