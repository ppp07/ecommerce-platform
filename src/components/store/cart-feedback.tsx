"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ShoppingBag } from "lucide-react";

import { EASE } from "@/components/motion/reveal";
import { ProductVisual } from "@/components/store/product-visual";
import { CartDrawer } from "@/components/store/cart-drawer";
import { QuickViewDialog } from "@/components/store/quick-view";
import { useCart } from "@/modules/cart/store";
import type { Product } from "@/modules/catalog/types";
import { productBg } from "@/lib/renders";

/**
 * Storefront UI state: cart feedback (fly-to-cart, rolling count, toast), the cart drawer and
 * quick view. Data lives in modules/cart (demo local persistence, behind the CartRepository
 * contract); this layer is presentation only.
 *
 * Fly-to-cart pattern adapted from Slab Skate Shop (MIT, © 2026 Kedhareswer Naidu), re-implemented
 * with Motion; no code copied.
 */
type Fly = { id: number; from: DOMRect; to: DOMRect; product: Product };

type Ctx = {
  count: number;
  addToCart: (product: Product, from?: DOMRect) => void;
  cartRef: React.RefObject<HTMLAnchorElement | null>;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  quickView: Product | null;
  openQuickView: (p: Product) => void;
  closeQuickView: () => void;
};

const Ctx = createContext<Ctx | null>(null);

export function useStoreUI() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStoreUI must be used inside CartFeedbackProvider");
  return ctx;
}

export function CartFeedbackProvider({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const cart = useCart();
  const cartRef = useRef<HTMLAnchorElement | null>(null);
  const [fly, setFly] = useState<Fly | null>(null);
  const [toast, setToast] = useState<{ id: number; name: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickView, setQuickView] = useState<Product | null>(null);
  const seq = useRef(0);

  const land = useCallback(
    (p: Product) => {
      cart.add(p.id);
      setToast({ id: ++seq.current, name: p.name });
    },
    [cart],
  );

  const addToCart = useCallback(
    (p: Product, from?: DOMRect) => {
      const to = cartRef.current?.getBoundingClientRect();
      if (reduce || !to || !from) return land(p);
      setFly({ id: ++seq.current, from, to, product: p });
    },
    [reduce, land],
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <Ctx.Provider
      value={{
        count: cart.count,
        addToCart,
        cartRef,
        drawerOpen,
        setDrawerOpen,
        quickView,
        openQuickView: setQuickView,
        closeQuickView: () => setQuickView(null),
      }}
    >
      {children}
      <CartDrawer />
      <QuickViewDialog />

      <AnimatePresence>
        {fly && (
          <motion.div
            key={fly.id}
            aria-hidden="true"
            className="pointer-events-none fixed top-0 left-0 z-[90] size-16 rounded-xl p-1.5 shadow-lg"
            style={{ background: productBg(fly.product) }}
            initial={{ x: fly.from.left + fly.from.width / 2 - 32, y: fly.from.top + fly.from.height / 2 - 32, scale: 1 }}
            animate={{ x: fly.to.left + fly.to.width / 2 - 32, y: fly.to.top + fly.to.height / 2 - 32, scale: 0.3 }}
            transition={{ duration: 0.75, ease: [0.5, 0, 0.2, 1] }}
            onAnimationComplete={() => {
              land(fly.product);
              setFly(null);
            }}
          >
            <span className="relative block size-full"><ProductVisual product={fly.product} sizes="64px" /></span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Polite live region stays mounted so screen readers announce additions. */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-[85] flex justify-end sm:left-auto">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.45, ease: EASE }}
              className="on-ink pointer-events-auto flex max-w-sm items-center gap-4 rounded-(--radius-tile) bg-ink p-4 text-ivory shadow-xl"
            >
              <p className="text-sm">
                <b className="font-semibold">{toast.name}</b> added to your preview cart. Checkout arrives in a later milestone.
              </p>
              <Link href="/cart" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-lime px-4 text-sm font-medium text-ink hover:bg-ivory">
                View cart
              </Link>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

/** Header cart link: progressive enhancement. Plain click opens the drawer; modified clicks / no-JS go to /cart. */
export function CartButton() {
  const { count, cartRef, setDrawerOpen } = useStoreUI();
  return (
    <Link
      ref={cartRef}
      href="/cart"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        setDrawerOpen(true);
      }}
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 hover:bg-sand"
      aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
      data-cursor="Cart"
    >
      <motion.span key={count} initial={{ scale: count ? 1.35 : 1 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 14 }} className="inline-flex">
        <ShoppingBag className="size-5" aria-hidden="true" />
      </motion.span>
      <span className="relative inline-flex h-5 min-w-3 items-center justify-center overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={count} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={{ duration: 0.35, ease: EASE }} className="spec tnum">
            {count}
          </motion.span>
        </AnimatePresence>
      </span>
    </Link>
  );
}
