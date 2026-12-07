import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <section className="container-wide py-24">
      <h1 className="display-lg text-display-lg">Nothing here. Yet.</h1>
      <p className="mt-6 max-w-md text-lg text-mute">That page doesn’t exist. Try the shop instead.</p>
      <Link href="/shop" className={`${buttonVariants({ size: "lg" })} mt-8`}>Browse the shop</Link>
    </section>
  );
}
