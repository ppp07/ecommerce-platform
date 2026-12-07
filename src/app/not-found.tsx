import Link from "next/link";

export default function RootNotFound() {
  return (
    <main className="container-wide py-24">
      <h1 className="display-lg text-display-lg">Nothing here.</h1>
      <p className="mt-6 max-w-md text-lg text-mute">That page doesn’t exist.</p>
      <Link href="/" className="mt-8 inline-flex min-h-11 items-center rounded-full bg-ink px-6 text-ivory">
        Back to APORIA
      </Link>
    </main>
  );
}
