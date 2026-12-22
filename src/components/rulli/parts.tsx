"use client";

// Small pieces shared by the screens of the Rulli app.
import { IconHeartFilled } from "@tabler/icons-react";
import { MiniProfile } from "../player/RulliHome";
import { type Item, SOURCE_LABEL, type Source } from "./data";

export const card = "rounded-[18px] p-4";
export const cardStyle = { background: "var(--surface)", boxShadow: "var(--card-shadow)" };

/** Minutes as the preview writes them: 45', 1h30'. */
export function fmtMins(m: number): string {
  const r = Math.round(m);
  if (r < 60) return `${r}'`;
  const h = Math.floor(r / 60);
  const rest = r % 60;
  return `${h}h${rest ? `${String(rest).padStart(2, "0")}'` : ""}`;
}

/** A workout's name without the « · durata» the RCA folder adds. */
export const shortName = (name: string) => name.split(" · ")[0];

const SOURCE_STYLE: Record<Source, React.CSSProperties> = {
  rca: { background: "var(--accent-bg)", color: "var(--accent-ink)" },
  int: { background: "var(--neutral-bg)", color: "var(--muted)" },
  mc: { background: "var(--brand)", color: "var(--on-brand)" },
};
export function SourceTag({ src }: { src: Source }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-[12px] font-semibold leading-none" style={SOURCE_STYLE[src]}>
      {SOURCE_LABEL[src]}
    </span>
  );
}

/** Pill buttons in a row («Tutte · RCA · Intervals», durations). */
export function Chips<T extends string | number>({ items, value, onChange, label }: { items: { v: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]" role="group" aria-label={label}>
      {items.map((it) => {
        const on = it.v === value;
        return (
          <button
            key={String(it.v)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.v)}
            className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 text-sm font-medium"
            style={on ? { background: "var(--foreground)", color: "var(--background)" } : { background: "var(--surface)", color: "var(--muted)", boxShadow: "var(--card-shadow)" }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** Two or three equal parts in a grey track (Piano / Libreria). */
export function Segmented<T extends string>({ items, value, onChange, label }: { items: { v: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex shrink-0 rounded-xl p-[3px]" style={{ background: "var(--neutral-bg)" }} role="group" aria-label={label}>
      {items.map((it) => {
        const on = it.v === value;
        return (
          <button
            key={it.v}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.v)}
            className="min-h-10 flex-1 rounded-[9px] px-2 text-sm font-semibold"
            style={on ? { background: "var(--surface)", color: "var(--foreground)", boxShadow: "var(--card-shadow)" } : { color: "var(--muted)" }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** One workout of the library: small profile, name, source, TSS and minutes. */
export function ItemRow({ it, fav, onOpen }: { it: Item; fav: boolean; onOpen: (it: Item) => void }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(it)} className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left">
        <MiniProfile blocks={it.w.blocks} height={28} className="w-14 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium">{shortName(it.w.name)}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[13px] text-muted">
            <SourceTag src={it.src} />
            <span className="num truncate">
              {fmtMins(it.mins)} · TSS {it.tss}
            </span>
          </div>
        </div>
        {fav && <IconHeartFilled size={16} className="shrink-0" style={{ color: "var(--critical-ink)" }} aria-label="preferita" />}
      </button>
    </li>
  );
}

export function List({ children }: { children: React.ReactNode }) {
  return (
    <ul className={`${card} divide-y divide-[var(--border)] py-1`} style={{ ...cardStyle, borderColor: "var(--border)" }}>
      {children}
    </ul>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <h2 className="px-1 text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>;
}
