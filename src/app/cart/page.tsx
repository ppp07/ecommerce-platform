import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your cart" };

export default function Page() {
  return (
    <section className="container-wide py-16 lg:py-24">
      <h1 className="display-lg text-display-lg">Your cart</h1>
      <p className="mt-6 max-w-md text-lg text-mute">Cart and checkout arrive in a later milestone.</p>
    </section>
  );
}
