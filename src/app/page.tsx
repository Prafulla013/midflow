import Link from "next/link";
import GateBand from "@/components/GateBand";
import ToolBrowser from "@/components/ToolBrowser";
import ToolSearch from "@/components/ToolSearch";
import { navCategories, searchEntries } from "@/lib/nav-data";
import { featuredSlugs, findTool, quickLinks } from "@/lib/tools";

export default function HomePage() {
  const featured = featuredSlugs.flatMap((slug) => {
    const tool = findTool(slug);
    return tool ? [tool] : [];
  });

  return (
    <>
      <section className="mx-auto grid max-w-7xl gap-14 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.3fr_1fr] lg:gap-20">
        <div>
          <p className="label rise text-ink-600">PDF / Image / Audio / Video</p>
          <h1 className="display rise mt-5 text-[clamp(3rem,7.5vw,6.25rem)] text-ink-900" style={{ ["--d" as string]: "0.08s" }}>Tools for the file jobs you keep putting off.</h1>
          <p className="rise mt-7 max-w-xl text-lg leading-relaxed text-ink-700" style={{ ["--d" as string]: "0.2s" }}>
            Edit the text inside a PDF, merge pages, convert to Word, compress a video, transcribe a recording. Most of it runs in your browser, so your files stay with you.
          </p>
          <div className="rise mt-9 max-w-xl" style={{ ["--d" as string]: "0.3s" }}>
            <ToolSearch entries={searchEntries} variant="hero" />
          </div>
          <p className="rise mt-5 text-sm text-ink-700" style={{ ["--d" as string]: "0.4s" }}>
            <span className="font-bold text-ink-900">Often needed:</span>{" "}
            {quickLinks.map((slug, index) => {
              const tool = findTool(slug);
              return tool ? (
                <span key={slug}>
                  {index > 0 ? <span aria-hidden> / </span> : null}
                  <Link href={`/tools/${slug}`} className="underline decoration-ink-400 underline-offset-4 hover:decoration-signal-600 hover:decoration-2">
                    {tool.title}
                  </Link>
                </span>
              ) : null;
            })}
          </p>
        </div>

        <aside aria-labelledby="most-used" className="self-end">
          <h2 id="most-used" className="label border-b border-ink-900 pb-3 text-ink-900">
            Most used
          </h2>
          <ol>
            {featured.map((tool, index) => (
              <li key={tool.slug} className="rise border-b border-ink-200" style={{ ["--d" as string]: `${0.25 + index * 0.08}s` }}>
                <Link href={`/tools/${tool.slug}`} className="group flex items-baseline gap-4 py-4">
                  <span className="font-mono text-sm text-ink-500">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1">
                    <span className="display block text-3xl text-ink-900 group-hover:text-signal-700">{tool.title}</span>
                    <span className="mt-1 line-clamp-1 block text-sm text-ink-700">{tool.summary}</span>
                  </span>
                  <span aria-hidden className="font-mono text-lg text-ink-500 transition-transform group-hover:translate-x-1 group-hover:text-signal-700">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </aside>
      </section>

      <section aria-labelledby="gate-heading">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-x-10 gap-y-3 px-4 pb-6 sm:px-6">
          <h2 id="gate-heading" className="display text-4xl text-ink-900 sm:text-5xl">
            Files in. Results out.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-ink-700">The line in the middle is where your file changes. Every tool here works the same way, from start to finish.</p>
        </div>
        <GateBand />
      </section>

      <section id="tools" aria-labelledby="browse-heading" className="mx-auto mt-28 max-w-7xl scroll-mt-20 px-4 sm:px-6">
        <h2 id="browse-heading" className="display text-5xl text-ink-900 sm:text-6xl">
          All tools
        </h2>
        <p className="mb-8 mt-3 max-w-xl text-ink-700">Pick a group to see only what you need.</p>
        <ToolBrowser categories={navCategories} />
      </section>

      <section aria-labelledby="files-heading" className="mx-auto mt-28 max-w-7xl px-4 sm:px-6">
        <h2 id="files-heading" className="display text-4xl text-ink-900 sm:text-5xl">
          What happens to your files
        </h2>
        <div className="mt-8 grid gap-0 border-t border-ink-900 md:grid-cols-3">
          {[
            { label: "On your device", text: "PDF, image, document, video and audio tools run inside your browser tab. The file is read, changed and saved without being uploaded." },
            { label: "Downloaded once", text: "Translation, transcription and text to speech use small AI models. They download the first time you use them and are kept in your browser, so later runs start faster." },
            { label: "Sent to our server", text: "Only the YouTube transcript tool. It sends the video link to fetch the captions. Nothing else you open here leaves your device." }
          ].map((item, index) => (
            <div key={item.label} className={`py-8 md:px-8 ${index > 0 ? "border-t border-ink-200 md:border-l md:border-t-0" : "md:pl-0"} ${index === 2 ? "md:pr-0" : ""}`}>
              <h3 className="label text-signal-700">{item.label}</h3>
              <p className="mt-3 leading-relaxed text-ink-800">{item.text}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
