"use client";

// A zone opened from the library (from preview A): source and duration filters, the search inside the zone, the rows.
// The Test zone starts with MasCoach's three guided tests (ramp, 20', CP), which the player runs by itself.
import { IconChevronLeft, IconPlayerPlayFilled, IconSearch, IconX } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { TEST_IDS, TEST_INFO, type TestKind } from "@/lib/player/fitnessTests";
import { categoryOf, DURATIONS, type Item, search, type Source, useFavourites, useLibrary } from "./data";
import { bySource, setSourceNow, sourceNow } from "./Home";
import { back, navigate } from "./nav";
import { card, cardStyle, Chips, ItemRow, Label, List } from "./parts";
import { WorkoutSheet } from "./WorkoutSheet";

type Filter = Source | "all" | "fav";

function GuidedTests() {
  return (
    <>
      <Label>Test guidati di MasCoach</Label>
      <ul className={`${card} divide-y divide-[var(--border)] py-1`} style={{ ...cardStyle, borderColor: "var(--border)" }}>
        {(Object.keys(TEST_IDS) as TestKind[]).map((k) => (
          <li key={k} className="flex min-h-14 items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium">Test {TEST_INFO[k].name.toLowerCase()}</div>
              <div className="text-[13px] text-muted">
                {TEST_INFO[k].minutes} · {TEST_INFO[k].gives}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/pedala/${TEST_IDS[k]}`)}
              aria-label={`Pedala: test ${TEST_INFO[k].name.toLowerCase()}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
              style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}
            >
              <IconPlayerPlayFilled size={16} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** `backLink`: the way back to the library; off where the top bar already has «Indietro» (the single app). */
export function Category({ cls, backLink = true }: { cls: string; backLink?: boolean }) {
  const { data: lib, error } = useLibrary();
  const favs = useFavourites();
  const cat = categoryOf(cls);
  const [src, setSrc] = useState<Filter>(sourceNow);
  const [dur, setDur] = useState(0);
  const [finding, setFinding] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Item | null>(null);
  const inCat = useMemo(() => (lib ? lib.items.filter((i) => i.c.cls === cls) : []), [lib, cls]);
  const shown = useMemo(() => {
    const bySrc = src === "fav" ? inCat.filter((i) => favs.has(i.w.id)) : bySource(inCat, src);
    return search(bySrc.filter((i) => DURATIONS[dur].test(i.mins)), q);
  }, [inCat, src, dur, q, favs]);
  const rca = inCat.filter((i) => i.src === "rca").length;
  return (
    <div className="space-y-3">
      {backLink && <div className="flex items-center gap-2">
        <button type="button" onClick={() => back("/libreria")} className="flex min-h-11 items-center gap-1 rounded-full pl-2 pr-3.5 text-sm font-medium" style={cardStyle}>
          <IconChevronLeft size={18} aria-hidden /> Libreria
        </button>
      </div>}
      <div className="flex items-center gap-3 px-1">
        <i className="block h-9 w-3 shrink-0 rounded" style={{ background: cat?.color ?? "var(--faint)" }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold leading-tight">{cat?.label ?? cls}</h1>
          <div className="num text-[13px] text-muted">
            {inCat.length} sedute{rca ? ` · ${rca} RCA` : ""} · {cat?.zone}
          </div>
        </div>
        <button
          type="button"
          aria-pressed={finding}
          aria-label={finding ? "Chiudi la ricerca" : `Cerca fra le sedute di ${cat?.label ?? cls}`}
          onClick={() => (finding ? (setFinding(false), setQ("")) : setFinding(true))}
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={cardStyle}
        >
          {finding ? <IconX size={18} aria-hidden /> : <IconSearch size={18} aria-hidden />}
        </button>
      </div>
      {finding && (
        <label className="flex min-h-12 items-center gap-2 rounded-2xl px-3.5" style={cardStyle}>
          <IconSearch size={18} className="shrink-0 text-muted" aria-hidden />
          <input
            type="search"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Cerca in ${cat?.label ?? cls}`}
            aria-label={`Cerca in ${cat?.label ?? cls}`}
            className="min-w-0 flex-1 bg-transparent py-3 text-[15px] outline-none placeholder:text-[color:var(--faint)]"
          />
        </label>
      )}
      <Chips<Filter>
        label="Fonte"
        value={src}
        onChange={(v) => (v !== "fav" && setSourceNow(v), setSrc(v))}
        items={[
          { v: "all", label: "Tutte" },
          ...(rca ? [{ v: "rca" as const, label: "RCA" }, { v: "int" as const, label: "Intervals" }] : []),
          { v: "fav", label: "♡ Preferite" },
        ]}
      />
      <Chips<number> label="Durata" value={dur} onChange={setDur} items={DURATIONS.map((d, i) => ({ v: i, label: d.label }))} />
      {cls === "test" && <GuidedTests />}
      {!lib ? (
        <p className="px-1 text-sm text-muted">{error ?? "Carico la libreria…"}</p>
      ) : shown.length === 0 ? (
        <p className="px-1 text-sm text-muted">{src === "fav" ? "Nessuna preferita qui: tocca ♡ su una seduta per tenerla a portata di mano." : "Nessuna seduta con questi filtri."}</p>
      ) : (
        <>
          {cls === "test" && <Label>Dalla libreria</Label>}
          <List>
            {shown.map((it) => (
              <ItemRow key={it.w.id} it={it} fav={favs.has(it.w.id)} onOpen={setOpen} />
            ))}
          </List>
        </>
      )}
      {open && lib && <WorkoutSheet it={open} ftp={lib.ftp} onClose={() => setOpen(null)} />}
    </div>
  );
}
