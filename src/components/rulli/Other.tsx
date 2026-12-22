"use client";

// Storico, Preferite, Profilo and the page that loads a workout into the one-page player.
import { IconChevronLeft, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { TrainerWorkoutData } from "@/lib/api/handlers";
import { bluetoothProblem } from "@/lib/ble/devices";
import { DEMO_WORKOUT_ID } from "@/lib/player/load";
import type { Recording } from "@/lib/player/recording";
import { listRecordings } from "@/lib/player/store";
import type { PlayerWorkout } from "@/lib/player/timeline";
import { AccentPicker } from "../brand/AccentPicker";
import { ThemeToggle } from "../brand/ThemeToggle";
import { CoachServerCard } from "../coach/CoachServerCard";
import { apiFetch } from "../data/transport";
import { capitalize, fmt, fmtDuration } from "../format";
import { RulliPlayer } from "../player/RulliPlayer";
import { SessionRow } from "../player/RulliHome";
import { uploadPending } from "../player/upload";
import { DiagnosticaCard } from "../sections/DiagnosticaCard";
import { StravaCard } from "../strava/StravaCard";
import { type Item, useFavourites, useLibrary, useRecentRides } from "./data";
import { back, navigate } from "./nav";
import { card, cardStyle, ItemRow, Label, List } from "./parts";
import { WorkoutSheet } from "./WorkoutSheet";

const noSubscribe = () => () => {};

export function Storico() {
  const [sessions, setSessions] = useState<Recording[] | null>(null);
  const reload = useCallback(() => void listRecordings().then((all) => setSessions(all.filter((r) => r.status !== "uploaded" || r.strava?.status === "error"))), []);
  useEffect(() => {
    const retry = () => void uploadPending().then(reload);
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [reload]);
  const { data, error } = useRecentRides(42);
  const rides = (data?.activities ?? []).filter((a) => a.category === "rulli").sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-3">
      <h1 className="px-1 text-[22px] font-bold">Storico</h1>
      {sessions && sessions.length > 0 && (
        <>
          <Label>Da mandare</Label>
          <section className={card} style={cardStyle}>
            <p className="text-sm text-muted">Non ancora su Intervals.icu, o non ancora su Strava: le mando appena c&apos;è la connessione.</p>
            <ul className="mt-1 divide-y" style={{ borderColor: "var(--border)" }}>
              {sessions.map((r) => (
                <SessionRow key={r.id} r={r} onChange={reload} />
              ))}
            </ul>
          </section>
        </>
      )}
      <Label>Sui rulli, ultime 6 settimane</Label>
      {!data ? (
        <p className="px-1 text-sm text-muted">{error ?? "Carico le uscite…"}</p>
      ) : rides.length === 0 ? (
        <p className="px-1 text-sm text-muted">Nessuna seduta sui rulli nelle ultime 6 settimane.</p>
      ) : (
        <List>
          {rides.map((a) => (
            <li key={a.id} className="flex min-h-14 items-center gap-3 py-2">
              <div className="num w-12 shrink-0 text-center text-[13px] leading-tight text-muted">
                {capitalize(new Date(`${a.date}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short" }))}
                <b className="block text-[17px] text-[color:var(--foreground)]">{Number(a.date.slice(8))}</b>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium">{a.name}</div>
                <div className="num text-[13px] text-muted">
                  {[fmtDuration(a.secs), a.avgWatts !== null ? fmt(a.avgWatts, 0, " W") : null, a.tss !== null ? `TSS ${Math.round(a.tss)}` : null, a.avgHr !== null ? `${Math.round(a.avgHr)} bpm` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
            </li>
          ))}
        </List>
      )}
    </div>
  );
}

export function Preferite() {
  const { data: lib, error } = useLibrary();
  const favs = useFavourites();
  const [open, setOpen] = useState<Item | null>(null);
  const items = (lib?.items ?? []).filter((i) => favs.has(i.w.id));
  return (
    <div className="space-y-3">
      <h1 className="px-1 text-[22px] font-bold">Preferite</h1>
      {!lib ? (
        <p className="px-1 text-sm text-muted">{error ?? "Carico la libreria…"}</p>
      ) : items.length === 0 ? (
        <section className={card} style={cardStyle}>
          <p className="text-sm text-muted">Ancora nessuna. Apri una seduta della libreria e tocca ♡: la ritrovi qui.</p>
        </section>
      ) : (
        <List>
          {items.map((it) => (
            <ItemRow key={it.w.id} it={it} fav onOpen={setOpen} />
          ))}
        </List>
      )}
      {open && lib && <WorkoutSheet it={open} ftp={lib.ftp} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** `extra`: the cards only the app file has (the Intervals key). */
export function Profilo({ extra }: { extra?: React.ReactNode }) {
  const problem = useSyncExternalStore(noSubscribe, bluetoothProblem, () => null);
  return (
    <div className="space-y-4">
      <h1 className="px-1 text-[22px] font-bold">Profilo</h1>
      {problem && (
        <p className="rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--warning-bg)", color: "var(--warning-ink)" }}>
          {problem}
        </p>
      )}
      <section className={card} style={cardStyle}>
        <h2 className="text-[15px] font-semibold">Prova del rullo</h2>
        <p className="mt-1 text-sm text-muted">14 minuti per controllare rullo, fascia, ERG e resistenza.</p>
        <button
          type="button"
          onClick={() => navigate(`/pedala/${DEMO_WORKOUT_ID}`)}
          className="mt-3 flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
          style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}
        >
          <IconPlayerPlayFilled size={16} aria-hidden /> Prova adesso
        </button>
      </section>
      {extra}
      <section className={`${card} space-y-4`} style={cardStyle}>
        <h2 className="text-[15px] font-semibold">Aspetto</h2>
        <ThemeToggle />
        <AccentPicker />
      </section>
      <CoachServerCard />
      <StravaCard />
      <DiagnosticaCard />
      <section className={`${card} text-sm text-muted`} style={cardStyle}>
        <h2 className="text-[15px] font-semibold text-[color:var(--foreground)]">Come funziona</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Le sedute che MasCoach mette nel Piano arrivano qui da sole: le due app leggono lo stesso calendario di Intervals.icu.</li>
          <li>«Metti nel Piano» scrive la seduta su Intervals.icu: la vede anche MasCoach.</li>
          <li>Chiudi le altre app che comandano il rullo (Zwift, My E-Training…): il rullo accetta un solo controllore.</li>
          <li>Rullo, fascia e pedali si collegano a mano a ogni seduta, dal menu ⋯ del player o dalla scheda «Prima di partire».</li>
          <li>A fine seduta il file va su Intervals.icu (e su Strava, se è collegato).</li>
        </ul>
      </section>
    </div>
  );
}

/** #/pedala/<id>: loads the workout (calendar event, library «lib-…», guided test or «prova») and opens the player. */
export function Ride({ id, activityLink = false }: { id: string; activityLink?: boolean }) {
  const [state, setState] = useState<{ id: string; workout: PlayerWorkout } | { id: string; error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    apiFetch(`/api/rulli/workout/${encodeURIComponent(id)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.ok) setState({ id, workout: (json as TrainerWorkoutData).workout });
        else setState({ id, error: (json as { error?: string }).error ?? res.statusText });
      })
      .catch((e) => alive && setState({ id, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [id]);
  const current = state?.id === id ? state : null;
  if (!current) return <p className="p-6 text-sm text-muted">Carico la seduta…</p>;
  if ("error" in current)
    return (
      <div className="space-y-3 p-4">
        <section className={card} style={cardStyle}>
          <h1 className="text-[15px] font-semibold">Seduta non disponibile</h1>
          <p className="mt-1 text-sm text-muted">{current.error}</p>
          <button type="button" onClick={() => back("/")} className="mt-3 flex min-h-11 items-center gap-1 rounded-xl px-3.5 text-sm font-medium" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}>
            <IconChevronLeft size={16} aria-hidden /> Indietro
          </button>
        </section>
      </div>
    );
  return <RulliPlayer workout={current.workout} activityLink={activityLink} onExit={() => back("/")} />;
}
