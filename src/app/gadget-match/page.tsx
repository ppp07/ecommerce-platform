import type { Metadata } from "next";

export const metadata: Metadata = { title: "Gadget Match" };

export default function Page() {
  return (
    <section className="container-wide py-16 lg:py-24">
      <h1 className="display-lg text-display-lg">Gadget Match</h1>
      <p className="mt-6 max-w-md text-lg text-mute">Describe your budget, how you will use it and the features you want. We will rank matches from our catalogue. Coming soon.</p>
    </section>
  );
}
