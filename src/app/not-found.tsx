import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-28 sm:px-6">
      <p className="label text-ink-600">Error 404</p>
      <h1 className="display mt-4 text-6xl text-ink-900 sm:text-7xl">That page is missing.</h1>
      <p className="mt-6 text-lg text-ink-700">The tool you wanted may have moved. The full list is on the home page.</p>
      <Link href="/" className="btn-primary mt-8">
        See all tools
      </Link>
    </section>
  );
}
