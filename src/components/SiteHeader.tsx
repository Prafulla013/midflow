"use client";

import clsx from "clsx";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Logo from "./Logo";
import ToolSearch from "./ToolSearch";

export interface HeaderCategory {
  id: string;
  title: string;
  short: string;
  blurb: string;
  tools: { slug: string; title: string; summary: string }[];
}

interface SiteHeaderProps {
  categories: HeaderCategory[];
  entries: { slug: string; title: string; summary: string }[];
}

export default function SiteHeader({ categories, entries }: SiteHeaderProps) {
  const pathname = usePathname();
  const [openId, setOpenId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const rootRef = useRef<HTMLElement>(null);

  const cancelClose = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpenId(null), 180);
  }, [cancelClose]);

  useEffect(() => {
    setOpenId(null);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (openId) buttons.current[openId]?.focus();
      setOpenId(null);
      setMobileOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpenId(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [openId]);

  const openCategory = categories.find((category) => category.id === openId);

  return (
    <header ref={rootRef} onMouseEnter={cancelClose} onMouseLeave={scheduleClose} className="sticky top-0 z-40 border-b border-ink-900 bg-paper-100">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="midflow, home" className="shrink-0 rounded-md">
          <Logo idPrefix="header-logo" className="h-8 w-auto sm:h-9" />
        </Link>

        <nav aria-label="Primary" className="hidden flex-1 items-center gap-1 lg:flex">
          {categories.map((category) => {
            const expanded = openId === category.id;
            return (
              <button
                key={category.id}
                ref={(node) => {
                  buttons.current[category.id] = node;
                }}
                type="button"
                aria-expanded={expanded}
                aria-controls={`menu-${category.id}`}
                onMouseEnter={() => {
                  cancelClose();
                  setOpenId(category.id);
                }}
                onClick={() => setOpenId(expanded ? null : category.id)}
                className={clsx(
                  "inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3.5 text-sm font-bold transition-colors",
                  expanded ? "bg-ink-900 text-paper-100" : "text-ink-900 hover:bg-paper-200"
                )}
              >
                {category.short}
                <span aria-hidden className={clsx("text-[10px] transition-transform", expanded && "rotate-180")}>
                  ▼
                </span>
              </button>
            );
          })}
        </nav>

        <div className="ml-auto hidden w-72 lg:block">
          <ToolSearch entries={entries} variant="header" />
        </div>
        <Link href="/tools/edit-pdf" className="btn-dark hidden lg:inline-flex">
          Edit a PDF
        </Link>

        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileOpen((current) => !current)}
          className="ml-auto inline-flex h-11 w-11 items-center justify-center rounded-md border border-ink-900 bg-white text-ink-900 lg:hidden"
        >
          {mobileOpen ? <X aria-hidden className="h-5 w-5" /> : <Menu aria-hidden className="h-5 w-5" />}
        </button>
      </div>

      {openCategory ? (
        <div id={`menu-${openCategory.id}`} className="absolute left-0 right-0 top-full hidden border-b border-ink-900 bg-paper-50 lg:block" onMouseEnter={cancelClose}>
          <div className="mx-auto grid max-w-7xl grid-cols-[240px_1fr] gap-12 px-6 py-8">
            <div>
              <h2 className="display text-4xl text-ink-900">{openCategory.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-700">{openCategory.blurb}</p>
            </div>
            <ul className="grid grid-cols-2 gap-x-8 xl:grid-cols-3">
              {openCategory.tools.map((tool) => (
                <li key={tool.slug} className="border-t border-ink-200">
                  <Link href={`/tools/${tool.slug}`} aria-current={pathname === `/tools/${tool.slug}` ? "page" : undefined} className="group block py-3 pr-2">
                    <span className="block w-fit text-[15px] font-bold text-ink-900 link-draw">{tool.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-ink-600">{tool.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div id="mobile-menu" hidden={!mobileOpen} className="fixed inset-x-0 bottom-0 top-16 overflow-y-auto border-t border-ink-900 bg-paper-100 px-4 pb-10 pt-4 lg:hidden">
        <ToolSearch entries={entries} variant="header" />
        <Link href="/tools/edit-pdf" className="btn-dark mt-4 w-full">
          Edit a PDF
        </Link>
        <div className="mt-6 border-t border-ink-900">
          {categories.map((category) => (
            <details key={category.id} className="group border-b border-ink-300">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between text-lg font-bold text-ink-900 [&::-webkit-details-marker]:hidden">
                <span>{category.title}</span>
                <span aria-hidden className="text-xs transition-transform group-open:rotate-180">
                  ▼
                </span>
              </summary>
              <ul className="pb-3">
                {category.tools.map((tool) => (
                  <li key={tool.slug}>
                    <Link href={`/tools/${tool.slug}`} className="flex min-h-[44px] items-center text-[15px] text-ink-800 hover:underline">
                      {tool.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </div>
    </header>
  );
}
