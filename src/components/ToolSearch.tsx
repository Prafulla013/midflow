"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";

interface SearchEntry {
  slug: string;
  title: string;
  summary: string;
}

interface ToolSearchProps {
  entries: SearchEntry[];
  variant: "header" | "hero";
}

function rank(entry: SearchEntry, terms: string[]): number {
  const title = entry.title.toLowerCase();
  const haystack = `${title} ${entry.summary.toLowerCase()} ${entry.slug.replace(/-/g, " ")}`;
  if (!terms.every((term) => haystack.includes(term))) return -1;
  return terms.reduce((score, term) => score + (title.startsWith(term) ? 3 : title.includes(term) ? 2 : 1), 0);
}

export default function ToolSearch({ entries, variant }: ToolSearchProps) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return [];
    return entries
      .map((entry) => ({ entry, score: rank(entry, terms) }))
      .filter((result) => result.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 7)
      .map((result) => result.entry);
  }, [entries, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    if (variant !== "header") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [variant]);

  const go = (slug: string) => {
    setOpen(false);
    setQuery("");
    router.push(`/tools/${slug}`);
  };

  const showList = open && query.trim().length > 0;
  const hero = variant === "hero";

  return (
    <div ref={wrapperRef} className="relative w-full">
      <label htmlFor={`${listId}-input`} className="sr-only">
        Search tools
      </label>
      <Search aria-hidden className={clsx("pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-600", hero ? "left-4 h-5 w-5" : "left-3 h-4 w-4")} />
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${results[active].slug}` : undefined}
        autoComplete="off"
        value={query}
        placeholder={hero ? "Search: merge, compress, word, transcribe…" : "Search tools"}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((current) => Math.min(results.length - 1, current + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((current) => Math.max(0, current - 1));
          } else if (event.key === "Enter" && results[active]) {
            event.preventDefault();
            go(results[active].slug);
          } else if (event.key === "Escape") {
            setOpen(false);
            setQuery("");
          }
        }}
        className={clsx(
          "w-full rounded-md border border-ink-900 bg-white text-ink-900 transition-shadow focus:outline-none focus:ring-2 focus:ring-ink-900 focus:ring-offset-2 focus:ring-offset-paper-100",
          hero ? "min-h-[56px] pl-12 pr-4 text-lg" : "min-h-[44px] pl-9 pr-3 text-sm"
        )}
      />
      <p className="sr-only" role="status" aria-live="polite">
        {showList ? `${results.length} tool${results.length === 1 ? "" : "s"} found` : ""}
      </p>
      {showList ? (
        <ul id={listId} role="listbox" aria-label="Matching tools" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[70vh] overflow-auto rounded-md border border-ink-900 bg-white">
          {results.length === 0 ? (
            <li className="px-4 py-3 text-sm text-ink-700">No tools match “{query}”. Try a shorter word.</li>
          ) : (
            results.map((entry, index) => (
              <li
                key={entry.slug}
                id={`${listId}-${entry.slug}`}
                role="option"
                aria-selected={index === active}
                onPointerEnter={() => setActive(index)}
                onClick={() => go(entry.slug)}
                className={clsx("cursor-pointer border-b border-ink-100 px-4 py-3 last:border-b-0", index === active ? "bg-paper-200 shadow-[inset_4px_0_0_0_#FF5B1F]" : "bg-white")}
              >
                <span className="block text-sm font-bold text-ink-900">{entry.title}</span>
                <span className="block truncate text-xs text-ink-600">{entry.summary}</span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
