"use client";

// Home of the Rulli app (from preview E): Piano = MasCoach's week, today's session with «Pedala», what was ridden and
// tomorrow; Libreria = search and the ten zone rows with how many workouts each (and how many from the RCA plans).
import { IconCheck, IconPlayerPlayFilled, IconSearch } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { type CalendarActivity, type CalendarWorkout, isBikeSession } from "@/lib/calendar";
import { addDays } from "@/lib/dates";
import { useDashboard } from "../data/remote";
import { capitalize, fmtDuration } from "../format";
import { MiniProfile } from "../player/RulliHome";
import { CATEGORIES, type Item, type Library, search, type Source, useFavourites, useLibrary, useWeek } from "./data";
import { navigate, replace } from "./nav";
import { card, cardStyle, ItemRow, Label, List, Segmented } from "./parts";
import { WorkoutSheet } from "./WorkoutSheet";

const BIKE_CATS = new Set(["strada", "offroad", "rulli"]);
const isRide = (a: CalendarActivity) => BIKE_CATS.has(a.category);
const dayName = (iso: string, style: "long" | "short" = "long") => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: style });
const maxZone = (w: CalendarWorkout) => w.blocks.reduce((m, b) => Math.max(m, b.zone), 0);

function Readiness() {
  const { data } = useDashboard();
  const level = data?.status.readiness.level;
  if (!level) return null;
  const SAY: Record<string, [string, string]> = { verde: ["sei verde", "good"], giallo: ["sei giallo", "warning"], rosso: ["sei rosso", "critical"], grigio: ["dati incompleti", "muted"] };
  const say = SAY[level];
  if (!say) return null;
  const color = say[1] === "muted" ? "var(--muted)" : `var(--${say[1]}-ink)`;
  return (
    <span className="text-[13px] font-semibold" style={{ color }}>
      ● {say[0]}
    </span>
  );
}

function PlannedCard({ w, isToday }: { w: CalendarWorkout; isToday: boolean }) {
  const playable = w.blocks.length > 0;
  return (
    <div className="space-y-2">
      <div className="text-[19px] font-bold leading-tight">{w.name}</div>
      {playable && (
        <div className="rounded-xl px-1.5 pt-2" style={{ background: "var(--neutral-bg)" }}>
          <MiniProfile blocks={w.blocks} height={40} />
        </div>
      )}
      <div className="flex items-center gap-2 text-[13px]">
        <span className="num text-muted">
          {[w.secs !== null ? fmtDuration(w.secs) : null, w.tss !== null ? `TSS ${Math.round(w.tss)}` : null].filter(Boolean).join(" · ")}
        </span>
        <span className="flex-1" />
        {isToday && <Readiness />}
      </div>
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={() => replace("/libreria")} className="min-h-11 flex-1 rounded-xl text-sm font-medium" style={{ background: "var(--neutral-bg)" }}>
          Cambia
        </button>
        {playable && (
          <button
            type="button"
            onClick={() => navigate(`/pedala/${w.id}`)}
            aria-label={`Pedala: ${w.name}`}
            className="flex min-h-11 flex-[2] items-center justify-center gap-2 rounded-xl text-sm font-semibold"
            style={{ background: "var(--brand)", color: "var(--on-brand)" }}
          >
            <IconPlayerPlayFilled size={16} aria-hidden /> Pedala
          </button>
        )}
      </div>
    </div>
  );
}

function DoneRow({ a }: { a: CalendarActivity }) {
  return (
    <li className="flex min-h-12 items-center gap-3 py-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: "var(--good-bg)", color: "var(--good-ink)" }}>
        <IconCheck size={16} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{a.name}</div>
        <div className="num text-[13px] text-muted">
          {capitalize(dayName(a.date, "short"))} · {fmtDuration(a.secs)}
          {a.tss !== null ? ` · TSS ${Math.round(a.tss)}` : ""}
        </div>
      </div>
    </li>
  );
}

function PlanRow({ w, when }: { w: CalendarWorkout; when?: string }) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <MiniProfile blocks={w.blocks} height={28} className="w-14 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{w.name}</div>
        <div className="num text-[13px] text-muted">{[when, w.secs !== null ? fmtDuration(w.secs) : null, w.tss !== null ? `TSS ${Math.round(w.tss)}` : null].filter(Boolean).join(" · ")}</div>
      </div>
      {w.blocks.length > 0 && (
        <button
          type="button"
          onClick={() => navigate(`/pedala/${w.id}`)}
          aria-label={`Pedala: ${w.name}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}
        >
          <IconPlayerPlayFilled size={16} aria-hidden />
        </button>
      )}
    </li>
  );
}

/** `upcoming`: every session still to do in the two weeks read, instead of tomorrow's only (the single app). */
function Piano({ upcoming }: { upcoming: boolean }) {
  const { data, error } = useWeek();
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return <p className="px-1 text-sm text-muted">{error ?? "Carico la settimana…"}</p>;
  const { today, from, cal } = data;
  const day = picked ?? today;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const planned = (d: string) => cal.workouts.filter((w) => w.date === d && isBikeSession(w));
  const done = (d: string) => cal.activities.filter((a) => a.date === d && isRide(a));
  const dayPlanned = planned(day);
  const dayDone = done(day);
  const weekDone = cal.activities.filter((a) => a.date >= from && a.date <= today && isRide(a) && a.date !== day).sort((a, b) => a.date.localeCompare(b.date));
  const tomorrow = addDays(day, 1);
  const next = planned(tomorrow);
  const later = upcoming ? cal.workouts.filter((w) => w.date > today && w.date !== day && isBikeSession(w)).sort((a, b) => a.date.localeCompare(b.date)) : [];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Questa settimana">
        {days.map((d) => {
          const p = planned(d);
          const ridden = done(d).length > 0;
          const on = d === day;
          const z = p.length ? Math.max(...p.map(maxZone)) : 0;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={`${capitalize(dayName(d))} ${Number(d.slice(8))}${d === today ? ", oggi" : ""}${ridden ? ", fatta" : p.length ? `, ${p.length === 1 ? "una seduta" : `${p.length} sedute`}` : ""}`}
              onClick={() => setPicked(d)}
              className="flex min-h-14 flex-col items-center justify-center rounded-[10px] px-0.5 py-1 text-[12px]"
              style={on ? { background: "var(--foreground)", color: "var(--background)" } : { ...cardStyle, color: "var(--muted)" }}
            >
              <span>{dayName(d, "short").slice(0, 1).toUpperCase()}</span>
              <b className="num text-[15px] leading-tight" style={{ color: on ? "var(--background)" : d === today ? "var(--accent-ink)" : "var(--foreground)" }}>
                {Number(d.slice(8))}
              </b>
              <i className="mt-1 block h-[5px] w-[70%] rounded-full" style={{ background: ridden ? "var(--good)" : z ? `var(--z${z})` : "transparent" }} aria-hidden />
            </button>
          );
        })}
      </div>

      <section className={card} style={cardStyle} aria-label="Seduta del giorno">
        <div className="mb-1 flex items-center gap-2">
          <span className="text-[13px] font-semibold uppercase tracking-wide text-muted">
            {capitalize(dayName(day))}
            {day === today ? " · oggi" : ""}
          </span>
          <span className="flex-1" />
          {dayPlanned.length > 0 && (
            <span className="inline-flex h-5 items-center rounded-md px-1.5 text-[12px] font-semibold" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
              MasCoach
            </span>
          )}
        </div>
        {dayDone.length > 0 && (
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {dayDone.map((a) => (
              <DoneRow key={a.id} a={a} />
            ))}
          </ul>
        )}
        {dayPlanned.length > 0 && dayDone.length === 0 ? (
          <div className="space-y-4">
            {dayPlanned.map((w) => (
              <PlannedCard key={w.id} w={w} isToday={day === today} />
            ))}
          </div>
        ) : dayDone.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">{day < today ? "Nessuna uscita in questo giorno." : "Niente in programma. Scegli una seduta dalla libreria."}</p>
            {day >= today && (
              <button type="button" onClick={() => replace("/libreria")} className="min-h-11 w-full rounded-xl text-sm font-semibold" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}>
                Apri la libreria
              </button>
            )}
          </div>
        ) : null}
      </section>

      {later.length > 0 && (
        <>
          <Label>Le prossime</Label>
          <List>
            {later.map((w) => (
              <PlanRow key={w.id} w={w} when={`${capitalize(dayName(w.date, "short"))} ${Number(w.date.slice(8))}`} />
            ))}
          </List>
        </>
      )}
      {weekDone.length > 0 && (
        <>
          <Label>Fatte questa settimana</Label>
          <List>
            {weekDone.map((a) => (
              <DoneRow key={a.id} a={a} />
            ))}
          </List>
        </>
      )}
      {!upcoming && next.length > 0 && (
        <>
          <Label>
            {tomorrow === addDays(today, 1) ? "Domani" : "Il giorno dopo"} · {dayName(tomorrow)}
          </Label>
          <List>
            {next.map((w) => (
              <PlanRow key={w.id} w={w} />
            ))}
          </List>
        </>
      )}
    </div>
  );
}

// The source filter is shared with the category pages for the whole app session.
let lastSource: Source | "all" = "all";
export const sourceNow = () => lastSource;
export const setSourceNow = (s: Source | "all") => (lastSource = s);
export const bySource = (items: Item[], s: Source | "all") => (s === "all" ? items : s === "rca" ? items.filter((i) => i.src === "rca") : items.filter((i) => i.src !== "rca"));

export function SourceChips({ lib, value, onChange }: { lib: Library; value: Source | "all"; onChange: (s: Source | "all") => void }) {
  const rca = lib.items.filter((i) => i.src === "rca").length;
  return (
    <Segmented
      label="Fonte"
      value={value === "mc" ? "int" : value}
      onChange={(v) => (setSourceNow(v), onChange(v))}
      items={[
        { v: "all", label: `Tutte ${lib.items.length}` },
        ...(rca ? [{ v: "rca" as const, label: `RCA ${rca}` }, { v: "int" as const, label: `Intervals ${lib.items.length - rca}` }] : []),
      ]}
    />
  );
}

function Libreria() {
  const { data: lib, error } = useLibrary();
  const favs = useFavourites();
  const [q, setQ] = useState("");
  const [src, setSrc] = useState(sourceNow);
  const [open, setOpen] = useState<Item | null>(null);
  const items = useMemo(() => (lib ? bySource(lib.items, src) : []), [lib, src]);
  const found = useMemo(() => (q.trim() ? search(items, q) : null), [items, q]);
  if (!lib) return <p className="px-1 text-sm text-muted">{error ?? "Carico la libreria…"}</p>;
  return (
    <div className="space-y-3">
      <label className="flex min-h-12 items-center gap-2 rounded-2xl px-3.5" style={cardStyle}>
        <IconSearch size={18} className="shrink-0 text-muted" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Cerca fra ${lib.items.length} sedute`}
          aria-label="Cerca una seduta"
          className="min-w-0 flex-1 bg-transparent py-3 text-[15px] outline-none placeholder:text-[color:var(--faint)]"
        />
      </label>
      <SourceChips lib={lib} value={src} onChange={setSrc} />
      {found ? (
        found.length === 0 ? (
          <p className="px-1 text-sm text-muted">Nessuna seduta con «{q.trim()}».</p>
        ) : (
          <>
            <Label>
              {found.length} {found.length === 1 ? "seduta" : "sedute"}
            </Label>
            <List>
              {found.slice(0, 80).map((it) => (
                <ItemRow key={it.w.id} it={it} fav={favs.has(it.w.id)} onOpen={setOpen} />
              ))}
            </List>
          </>
        )
      ) : (
        <ul className="space-y-1.5" aria-label="Zone di allenamento">
          {CATEGORIES.map((c) => {
            const inCat = items.filter((i) => i.c.cls === c.cls);
            const rca = inCat.filter((i) => i.src === "rca").length;
            if (!inCat.length && c.cls !== "test") return null;
            return (
              <li key={c.cls}>
                <button
                  type="button"
                  onClick={() => navigate(`/libreria/${c.cls}`)}
                  className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl py-1.5 pl-1.5 pr-3.5 text-left"
                  style={cardStyle}
                >
                  <i className="block h-10 w-2.5 shrink-0 rounded-md" style={{ background: c.color }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <b className="block text-[15px] font-semibold leading-tight">{c.label}</b>
                    <small className="block text-[13px] text-muted">{c.sub}</small>
                  </span>
                  <span className="num text-[17px] font-semibold">{inCat.length}</span>
                  {rca > 0 && src === "all" && <span className="num w-14 text-right text-[13px] text-muted">{rca} RCA ›</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && <WorkoutSheet it={open} ftp={lib.ftp} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** The Rulli app opens on it (Piano / Libreria); the single app has it as «Allenamenti» (Da fare / Libreria). */
export function Home({ view, planPath = "/", planLabel = "Piano", upcoming = false }: { view: "piano" | "libreria"; planPath?: string; planLabel?: string; upcoming?: boolean }) {
  return (
    <div className="space-y-3">
      <Segmented
        label="Vista"
        value={view}
        onChange={(v) => replace(v === "piano" ? planPath : "/libreria")}
        items={[
          { v: "piano", label: planLabel },
          { v: "libreria", label: "Libreria" },
        ]}
      />
      {view === "piano" ? <Piano upcoming={upcoming} /> : <Libreria />}
    </div>
  );
}

