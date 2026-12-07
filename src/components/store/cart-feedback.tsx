"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ShoppingBag } from "lucide-react";

import { EASE } from "@/components/motion/reveal";
import { ProductArt } from "@/components/store/product-art";
import type { ArtKind } from "@/lib/collections";

/**
 * Cart *feedback* only (milestone: visual refinement). The count lives in memory
 * and is NOT a cart: no persistence, no pricing, no inventory. The real cart
 * module replaces the state while keeping this feedback layer.
 *
 * Pattern adapted from Slab Skate Shop (MIT, © 2026 Kedhareswer Naidu): a thumbnail
 * flies from the button to the nav cart, the count rolls over as it lands, and a
 * status toast offers the next step. Re-implemented with Motion; no code copied.
 */
type Item = { name: string; art: ArtKind; tile: string; accent: string };
type Fly = { id: number; from: DOMRect; to: DOMRect; item: Item };

type Ctx = {
  count: number;
  add: (item: Item, from: DOMRect) => void;
  cartRef: React.RefObject<HTMLAnchorElement | null>;
};

const CartCtx = createContext<Ctx | null>(null);

export function useCartFeedback() {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error("useCartFeedback must be used inside CartFeedbackProvider");
  return ctx;
}

export function CartFeedbackProvider({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const cartRef = useRef<HTMLAnchorElement | null>(null);
  const [count, setCount] = useState(0);
  const [fly, setFly] = useState<Fly | null>(null);
  const [toast, setToast] = useState<{ id: number; name: string } | null>(null);
  const seq = useRef(0);

  const land = useCallback((item: Item) => {
    setCount((c) => c + 1);
    setToast({ id: ++seq.current, name: item.name });
  }, []);

  const add = useCallback(
    (item: Item, from: DOMRect) => {
      const to = cartRef.current?.getBoundingClientRect();
      if (reduce || !to) return land(item);
      setFly({ id: ++seq.current, from, to, item });
    },
    [reduce, land],
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <CartCtx.Provider value={{ count, add, cartRef }}>
      {children}

      {/* Flying thumbnail: transform-only, pointer-events none, decorative. */}
      <AnimatePresence>
        {fly && (
          <motion.div
            key={fly.id}
            aria-hidden="true"
            className="pointer-events-none fixed top-0 left-0 z-[70] size-16 rounded-xl p-1.5 shadow-lg"
            style={{ background: fly.item.tile }}
            initial={{ x: fly.from.left + fly.from.width / 2 - 32, y: fly.from.top + fly.from.height / 2 - 32, scale: 1 }}
            animate={{
              x: fly.to.left + fly.to.width / 2 - 32,
              y: fly.to.top + fly.to.height / 2 - 32,
              scale: 0.3,
            }}
            transition={{ duration: 0.75, ease: [0.5, 0, 0.2, 1] }}
            onAnimationComplete={() => {
              land(fly.item);
              setFly(null);
            }}
          >
            <ProductArt kind={fly.item.art} accent={fly.item.accent} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Polite live region stays mounted so screen readers announce additions. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-[65] flex justify-end sm:left-auto"
      >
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
                <b className="font-semibold">{toast.name}</b> added to your preview cart. Checkout
                arrives in a later milestone.
              </p>
              <Link
                href="/cart"
                className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-lime px-4 text-sm font-medium text-ink hover:bg-ivory"
              >
                View cart
              </Link>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </CartCtx.Provider>
  );
}

/** Header cart button: the count rolls over when an item lands. */
export function CartButton() {
  const { count, cartRef } = useCartFeedback();
  return (
    <Link
      ref={cartRef}
      href="/cart"
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 hover:bg-sand"
      aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
    >
      <motion.span
        key={count}
        initial={{ scale: count ? 1.35 : 1 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 14 }}
        className="inline-flex"
      >
        <ShoppingBag className="size-5" aria-hidden="true" />
      </motion.span>
      <span className="relative inline-flex h-5 min-w-3 items-center justify-center overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={count}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "-100%" }}
            transition={{ duration: 0.35, ease: EASE }}
            className="spec tnum"
          >
            {count}
          </motion.span>
        </AnimatePresence>
      </span>
    </Link>
  );
}
