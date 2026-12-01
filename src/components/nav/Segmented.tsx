"use client";

// The views of one page side by side (Piano: Settimana / Stagione; Analisi: Forma / Potenza / Cuore / Recupero / Tendenze). One style for
// every switch of the phone app, 44 px tall (design D with the rules of A, 19 November 2026: there were two kinds of tabs).
import Link from "next/link";
import { useEffect, useRef } from "react";

export type SegmentedItem = { id: string; label: string; href: string };

/** Up to this many views share the width; more (Analisi since «Tendenze», 1 December 2026) keep their whole label and scroll sideways. */
const FIT = 4;

export function Segmented({
  label,
  items,
  current,
  onPick,
}: {
  label: string;
  items: SegmentedItem[];
  current: string;
  /** Instead of following the link (e.g. a view of the same page that must not add a step to the history). */
  onPick?: (item: SegmentedItem) => void;
}) {
  const scroll = items.length > FIT;
  const nav = useRef<HTMLElement>(null);
  // The open view stays in sight when the row scrolls (e.g. Tendenze opened from a link).
  useEffect(() => {
    if (!scroll) return;
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = nav.current;
    if (el && box) box.scrollTo({ left: Math.max(0, el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2), behavior: "smooth" });
  }, [current, scroll]);
  return (
    <nav
      ref={nav}
      aria-label={label}
      data-noswipe={scroll ? "" : undefined}
      className={`flex gap-1 rounded-2xl p-1 ${scroll ? "overflow-x-auto" : ""}`}
      style={{ background: "var(--neutral-bg)", ...(scroll ? { scrollbarWidth: "none" } : {}) }}
    >
      {items.map((it) => {
        const on = it.id === current;
        return (
          <Link
            key={it.id}
            href={it.href}
            onClick={
              onPick
                ? (e) => {
                    if (e.metaKey || e.ctrlKey) return;
                    e.preventDefault();
                    onPick(it);
                  }
                : undefined
            }
            aria-current={on ? "page" : undefined}
            // px-1: «Recupero» fits in a quarter of a 360 px phone (with px-2 it was cut to «Recupe…»).
            className={`flex min-h-11 items-center justify-center rounded-xl text-sm ${scroll ? "flex-none px-3" : "min-w-0 flex-1 px-1"}`}
            style={on ? { background: "var(--accent-bg)", color: "var(--accent-ink)", fontWeight: 600 } : { color: "var(--muted)" }}
          >
            <span className={scroll ? "whitespace-nowrap" : "truncate"}>{it.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
