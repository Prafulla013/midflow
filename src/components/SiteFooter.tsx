import Link from "next/link";
import { categories, isPreset, toolsInCategory } from "@/lib/tools";
import Autograph from "./Autograph";
import Logo from "./Logo";

const FIRST_YEAR = 2026;

export default function SiteFooter() {
  const currentYear = new Date().getFullYear();
  const years = currentYear > FIRST_YEAR ? `${FIRST_YEAR}–${currentYear}` : `${FIRST_YEAR}`;
  return (
    <footer className="mt-28 border-t border-ink-900 bg-paper-100">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_2fr]">
        <div>
          <Link href="/" aria-label="midflow, home" className="inline-block rounded-md">
            <Logo idPrefix="footer-logo" animate={false} className="h-9 w-auto" />
          </Link>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-ink-700">Everyday tools for PDFs, images, audio and video. Most of them run in your browser, so your files stay on your device.</p>
        </div>
        <div className="grid gap-8 sm:grid-cols-3 lg:grid-cols-5">
          {categories.map((category) => (
            <nav key={category.id} aria-label={`${category.short} tools`}>
              <h2 className="label text-ink-600">{category.short}</h2>
              <ul className="mt-3 space-y-0.5">
                {toolsInCategory(category.id)
                  .filter((tool) => !isPreset(tool.slug))
                  .slice(0, 5)
                  .map((tool) => (
                    <li key={tool.slug}>
                      <Link href={`/tools/${tool.slug}`} className="inline-flex min-h-[32px] items-center text-sm text-ink-900 hover:underline">
                        {tool.title}
                      </Link>
                    </li>
                  ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>

      <div className="border-t border-ink-900">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto]">
          <div>
            <p className="label text-ink-600">Created by</p>
            <p className="display mt-2 text-4xl text-ink-900 sm:text-5xl">Prafulla Shrestha</p>
            <p className="mt-4 text-sm text-ink-700">
              © {years} Prafulla Shrestha. All rights reserved. midflow is the creator&apos;s own work. Names and logos of other products belong to their owners.
            </p>
          </div>
          <Autograph className="w-[240px] max-w-full md:w-[300px]" />
        </div>
      </div>

      <div className="border-t border-ink-200">
        <nav aria-label="Legal" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 px-4 py-3 text-sm text-ink-700 sm:px-6">
          <Link href="/privacy" className="inline-flex min-h-[40px] items-center hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="inline-flex min-h-[40px] items-center hover:underline">
            Terms
          </Link>
          <Link href="/contact" className="inline-flex min-h-[40px] items-center hover:underline">
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  );
}
