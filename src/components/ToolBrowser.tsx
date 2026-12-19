"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface BrowserCategory {
  id: string;
  title: string;
  short: string;
  blurb: string;
  tools: { slug: string; title: string; summary: string }[];
}

export default function ToolBrowser({ categories }: { categories: BrowserCategory[] }) {
  const [selected, setSelected] = useState<string>(categories[0].id);
  const [bar, setBar] = useState({ left: 0, width: 0, ready: false });
  const rowRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const syncFromHash = () => {
      const match = /^#tools-(\w+)$/.exec(window.location.hash);
      if (match && (match[1] === "all" || categories.some((category) => category.id === match[1]))) setSelected(match[1]);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [categories]);

  useLayoutEffect(() => {
    const measure = () => {
      const tab = tabRefs.current[selected];
      const row = rowRef.current;
      if (!tab || !row) return;
      const tabBox = tab.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      setBar({ left: tabBox.left - rowBox.left, width: tabBox.width, ready: true });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [selected]);

  const visible = selected === "all" ? categories : categories.filter((category) => category.id === selected);
  const tabs = [...categories.map((category) => ({ id: category.id, label: category.short, count: category.tools.length })), { id: "all", label: "Everything", count: categories.reduce((sum, category) => sum + category.tools.length, 0) }];

  return (
    <div>
      <div ref={rowRef} role="group" aria-label="Filter tools by category" className="relative flex flex-wrap gap-x-1 border-b border-ink-900">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[tab.id] = node;
            }}
            type="button"
            aria-pressed={selected === tab.id}
            onClick={() => setSelected(tab.id)}
            className={clsx("inline-flex min-h-[48px] items-center gap-2 px-4 text-[15px] font-bold transition-colors", selected === tab.id ? "text-ink-900" : "text-ink-600 hover:text-ink-900")}
          >
            {tab.label}
            <span className={clsx("font-mono text-xs", selected === tab.id ? "text-signal-700" : "text-ink-500")}>{tab.count}</span>
          </button>
        ))}
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-px h-1 bg-signal-500 transition-[left,width] duration-500 ease-[cubic-bezier(0.7,0,0.2,1)]"
          style={{ left: bar.left, width: bar.width, opacity: bar.ready ? 1 : 0 }}
        />
      </div>

      <div key={selected} className="mt-10 space-y-16" aria-live="polite">
        {visible.map((category) => (
          <section key={category.id} aria-labelledby={`heading-${category.id}`}>
            <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h3 id={`heading-${category.id}`} className="display text-3xl text-ink-900">
                {category.title}
              </h3>
              <p className="text-sm text-ink-700">{category.blurb}</p>
            </div>
            <ul className="grid gap-x-10 md:grid-cols-2">
              {category.tools.map((tool, index) => (
                <li key={tool.slug} className="rise border-t border-ink-200" style={{ ["--d" as string]: `${Math.min(index, 12) * 0.035}s` }}>
                  <Link href={`/tools/${tool.slug}`} className="group flex items-start justify-between gap-4 py-4">
                    <span className="min-w-0">
                      <span className="link-draw block w-fit text-base font-bold text-ink-900">{tool.title}</span>
                      <span className="mt-1 line-clamp-2 block text-sm leading-snug text-ink-700">{tool.summary}</span>
                    </span>
                    <span aria-hidden className="mt-0.5 font-mono text-sm text-ink-500 transition-transform duration-300 group-hover:translate-x-1.5 group-hover:text-signal-700">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
