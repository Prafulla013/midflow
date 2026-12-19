import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import InlineRightAdUnit from "@/components/InlineRightAdUnit";
import ToolWorkspace from "@/components/ToolWorkspace";
import { categories, findTool, relatedTools, tools } from "@/lib/tools";
import type { ToolExecution } from "@/lib/types";

const executionInfo: Record<ToolExecution, { label: string; note: string }> = {
  browser: { label: "Runs in your browser", note: "Your file is processed on your device and is not uploaded." },
  server: { label: "Uses our server", note: "The link you enter is sent to our server to fetch the captions." }
};

export function generateStaticParams() {
  return tools.map((tool) => ({ slug: tool.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const tool = findTool(params.slug);
  if (!tool) return {};
  return { title: tool.title, description: tool.summary, alternates: { canonical: `/tools/${tool.slug}` } };
}

export default function ToolPage({ params }: { params: { slug: string } }) {
  const tool = findTool(params.slug);
  if (!tool) notFound();
  const category = categories.find((entry) => entry.id === tool.category);
  const info = executionInfo[tool.execution];
  const related = relatedTools(tool);

  return (
    <article className="mx-auto max-w-6xl px-4 pb-4 pt-8 sm:px-6 sm:pt-12">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_260px]">
        <header>
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-x-2 font-mono text-xs uppercase tracking-wider text-ink-600">
              <li>
                <Link href="/" className="inline-flex min-h-[32px] items-center hover:text-ink-900 hover:underline">
                  Home
                </Link>
              </li>
              {category ? (
                <>
                  <li aria-hidden>/</li>
                  <li>
                    <Link href={`/#tools-${category.id}`} className="inline-flex min-h-[32px] items-center hover:text-ink-900 hover:underline">
                      {category.short}
                    </Link>
                  </li>
                </>
              ) : null}
              <li aria-hidden>/</li>
              <li aria-current="page" className="font-medium text-ink-900">
                {tool.title}
              </li>
            </ol>
          </nav>
          <h1 className="display rise mt-5 text-[clamp(2.5rem,6vw,4.75rem)] text-ink-900">{tool.title}</h1>
          <p className="rise mt-5 max-w-xl text-lg leading-relaxed text-ink-700" style={{ ["--d" as string]: "0.1s" }}>{tool.summary}</p>
          <p className="mt-6 flex items-center gap-2 text-sm font-bold text-ink-900">
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-moss-700" />
            {info.label}
            <span className="font-normal text-ink-700">. {info.note}</span>
          </p>
          {tool.modelNote ? <p className="mt-2 max-w-xl border-l-2 border-signal-500 pl-3 text-sm leading-relaxed text-ink-700">{tool.modelNote}</p> : null}
        </header>
        <InlineRightAdUnit />
      </div>

      <div className="mt-10">
        <ToolWorkspace tool={tool} />
      </div>

      {related.length > 0 ? (
        <section aria-labelledby="related-heading" className="mt-20">
          <h2 id="related-heading" className="display text-3xl text-ink-900">
            More in {category?.short}
          </h2>
          <ul className="mt-4 grid gap-x-10 md:grid-cols-2">
            {related.map((entry) => (
              <li key={entry.slug} className="border-t border-ink-200">
                <Link href={`/tools/${entry.slug}`} className="group flex items-start justify-between gap-4 py-4">
                  <span>
                    <span className="block font-bold text-ink-900 link-draw">{entry.title}</span>
                    <span className="mt-1 line-clamp-1 block text-sm text-ink-700">{entry.summary}</span>
                  </span>
                  <span aria-hidden className="font-mono text-ink-500 group-hover:text-signal-700">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
