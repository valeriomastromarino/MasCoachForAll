"use client";

// Season: the first planning screen asks for the goals (peak period, optional A race), where the weekdays are ridden, the
// ramp rate the athlete accepts, the hours and the days off; then it shows the plan week by week (lib/training/season.ts).
// A season cancelled and set up again keeps its answers and goes on from where it was, not from Base 1 (25 December 2026).
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { addDays, weekStart } from "@/lib/dates";
import type { CalendarData } from "@/lib/api/handlers";
import type { DashboardData } from "@/lib/dashboard";
import { loadProfile, PROFILE_EVENT, profileSnapshot } from "@/lib/profile/profile";
import { PHASE_INFO, phaseNow, planFromToday, RAMP_TARGET, type RampLevel, ridingSteadily, type SeasonSetup, seasonEnd, startGoingOn, type WeekdayPlace } from "@/lib/training/season";
import { clearSeason, loadLastSeason, loadSeason, SEASON_EVENT, saveSeason, seasonSnapshot } from "@/lib/training/seasonStore";
import { withWeekdayPlace } from "@/lib/training/weeks";
import { scheduleCloudPush } from "../data/cloud";
import { useLife } from "../data/trainingData";
import { apiFetch } from "../data/transport";
import { Chip, Divider, Err, Grid2, Label, Note, One, Text } from "../firstrun/FirstRun";
import { fmtDay } from "../format";
import { SeasonWeeks } from "./SeasonWeeks";
import { SectionPage } from "./SectionPage";

const subscribe = (cb: () => void) => {
  window.addEventListener(SEASON_EVENT, cb);
  return () => window.removeEventListener(SEASON_EVENT, cb);
};
const subscribeProfile = (cb: () => void) => {
  window.addEventListener(PROFILE_EVENT, cb);
  return () => window.removeEventListener(PROFILE_EVENT, cb);
};
/** The athlete sheet saved on this device. */
function useSheet() {
  const raw = useSyncExternalStore(subscribeProfile, profileSnapshot, () => "");
  return useMemo(() => (raw ? loadProfile()?.profile : undefined), [raw]);
}

const PLACES: [WeekdayPlace, string][] = [
  ["indoor", "Rulli"],
  ["outdoor", "Outdoor"],
];
/** What the choice means for the week, in one line. */
const placeHint = (place: WeekdayPlace | undefined, trainerMax: string | undefined) =>
  place === "indoor"
    ? `Sui rulli, al massimo ${trainerMax ?? "75 min"} a seduta. Sabato e domenica sempre fuori.`
    : place === "outdoor"
      ? "Sempre fuori, anche in settimana."
      : "Non hai ancora scelto: per ora decide la tua scheda atleta, seduta per seduta.";

const RAMP_LABEL: Record<RampLevel, string> = {
  prudente: "Prudente (circa +2-3 CTL a settimana)",
  bilanciato: "Bilanciato (circa +3-4)",
  aggressivo: "Aggressivo (circa +5-6)",
};
const RAMP_KEYS = Object.keys(RAMP_LABEL) as RampLevel[];
const HORIZONS: [string, number][] = [
  ["8 mesi", 36],
  ["9 mesi", 40],
  ["12 mesi", 52],
];


const hoursFrom = (oreMax: string | undefined): string => (oreMax && /^\d+$/.test(oreMax) ? oreMax : "");

type Found = { race: { date: string; name: string } | null; stops: { from: string; to: string; label: string }[] };

/** Races and holidays already on the Intervals.icu calendar, read in 70-day chunks (the API's limit). */
async function readCalendar(today: string, weeks: number, ftp: number | null): Promise<Found> {
  const found: Found = { race: null, stops: [] };
  const chunks = Math.ceil((weeks * 7) / 70);
  const results = await Promise.all(
    Array.from({ length: chunks }, (_, i) =>
      apiFetch(`/api/calendar?from=${addDays(today, i * 70)}&to=${addDays(today, i * 70 + 69)}&ftp=${ftp ?? ""}`)
        .then((r) => (r.ok ? (r.json() as Promise<CalendarData>) : null))
        .catch(() => null),
    ),
  );
  const seen = new Set<string>();
  for (const c of results) {
    for (const e of c?.events ?? []) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      if (e.category === "RACE_A" && !found.race) found.race = { date: e.date, name: e.name };
      if (e.category === "HOLIDAY") found.stops.push({ from: e.date, to: e.endDate ?? e.date, label: e.name });
    }
  }
  return found;
}

// ── Setup form ───────────────────────────────────────────────────────────────────────────────────

type Draft = {
  hasPeak: "Sì" | "No";
  peakStart: string;
  peakWeeks: string;
  hasRace: "Sì" | "No";
  raceName: string;
  raceDate: string;
  raceTipo: string;
  /** Monday to Friday; missing in a season set up before the question existed. */
  place: WeekdayPlace | undefined;
  /** When this week would be Base 1: go on as if it was already ridden, or start from it. */
  goOn: boolean;
  ramp: RampLevel;
  horizon: number;
  maxHours: string;
  stops: { from: string; to: string; label: string; on: boolean }[];
  newFrom: string;
  newTo: string;
};

/** The answers to show: the ones of the season being edited, or of the one just cancelled (`prev`), or the athlete sheet's. */
function draftFrom(initial: SeasonSetup | null, prev: SeasonSetup | null, data: DashboardData): Draft {
  const setup = initial ?? prev;
  const sheet = loadProfile()?.profile;
  return {
    hasPeak: setup ? (setup.peak ? "Sì" : "No") : "Sì",
    peakStart: setup?.peak?.start ?? "",
    peakWeeks: String(setup?.peak?.weeks ?? 8),
    hasRace: setup?.raceA ? "Sì" : "No",
    raceName: setup?.raceA?.name ?? "",
    raceDate: setup?.raceA?.date ?? "",
    raceTipo: setup?.raceA?.tipo ?? "",
    place: setup?.weekdayPlace ?? (initial ? undefined : /rulli/i.test(sheet?.intervalliDove ?? "") ? "indoor" : "outdoor"),
    goOn: initial ? phaseNow(initial, data.today) !== "base_1" : prev !== null || ridingSteadily(data.weekly, data.today),
    ramp: setup?.ramp ?? "prudente",
    horizon: setup?.horizonWeeks ?? 40,
    maxHours: setup?.maxHours ? String(setup.maxHours) : hoursFrom(sheet?.oreMax),
    stops: (setup?.stops ?? []).map((s) => ({ from: s.from, to: s.to, label: s.label ?? "", on: true })),
    newFrom: "",
    newTo: "",
  };
}

/** The season as the answers stand; a goal without a good date yet is left out. `kept` = what the form does not ask (light weeks, blocks, days fixed by hand). */
function setupFrom(d: Draft, start: string, today: string, kept: Partial<SeasonSetup> | null): SeasonSetup {
  const weeks = Number(d.peakWeeks);
  const goodDate = (date: string, was: string | undefined) => !!date && (date >= today || date === was);
  return {
    ...(kept ?? {}),
    start,
    horizonWeeks: d.horizon,
    raceA: d.hasRace === "Sì" && goodDate(d.raceDate, kept?.raceA?.date) ? { date: d.raceDate, name: d.raceName || undefined, tipo: d.raceTipo || undefined } : null,
    peak: d.hasPeak === "Sì" && goodDate(d.peakStart, kept?.peak?.start) && weeks >= 1 && weeks <= 8 ? { start: d.peakStart, weeks } : null,
    ramp: d.ramp,
    stops: d.stops.filter((s) => s.on).map((s) => ({ from: s.from, to: s.to, label: s.label || undefined })),
    maxHours: d.maxHours ? Number(d.maxHours) : null,
    ...(d.place ? { weekdayPlace: d.place } : {}),
  };
}

/** `initial` = the season being edited; `prev` = the one cancelled before this new one, when its goal is still ahead. */
function SetupForm({ data, initial, prev, onSaved }: { data: DashboardData; initial: SeasonSetup | null; prev: SeasonSetup | null; onSaved: () => void }) {
  const [d, setD] = useState<Draft>(() => draftFrom(initial, prev, data));
  const sheet = useSheet();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(!initial);
  const today = data.today;
  const ftp = data.athlete.ftp;

  useEffect(() => {
    if (initial) return;
    let live = true;
    void readCalendar(today, d.horizon, ftp).then((f) => {
      if (!live) return;
      setD((cur) => ({
        ...cur,
        hasRace: f.race && !cur.raceDate ? "Sì" : cur.hasRace,
        raceName: cur.raceName || f.race?.name || "",
        raceDate: cur.raceDate || f.race?.date || "",
        stops: cur.stops.length ? cur.stops : f.stops.map((s) => ({ ...s, on: true })),
      }));
      setReading(false);
    });
    return () => {
      live = false;
    };
    // The calendar is read once, with the first horizon.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (patch: Partial<Draft>) => {
    setD((cur) => ({ ...cur, ...patch }));
    setError("");
  };

  // What the form does not ask stays: editing keeps the light weeks, the blocks and the days fixed by hand (until 25 December
  // 2026 it lost them); a season set up again keeps only the light weeks already ridden, which set the rhythm of the next ones.
  const kept: Partial<SeasonSetup> | null = initial
    ? d.place
      ? withWeekdayPlace(initial, d.place, today)
      : initial
    : prev?.lightWeeks?.length && d.goOn
      ? { lightWeeks: prev.lightWeeks.filter((w) => w < weekStart(today)) }
      : null;
  // Editing keeps the day the season began: phases and light weeks stay on their dates. When this week would be Base 1 the
  // athlete says whether it is already ridden: then the season begins as far back as it takes to go on from here.
  const usual = initial?.start ?? today;
  const asked = setupFrom(d, usual, today, kept);
  const inBase1 = phaseNow(asked, today) === "base_1";
  const onward = startGoingOn(asked, initial ?? prev, today);
  const start = d.goOn && (inBase1 || !initial) ? onward : usual;

  const save = () => {
    const peakWeeks = Number(d.peakWeeks);
    if (d.hasPeak === "Sì") {
      if (!d.peakStart) return setError("Scrivi quando inizia il periodo di picco.");
      if (d.peakStart < today && d.peakStart !== initial?.peak?.start) return setError("Il periodo di picco deve iniziare da oggi in poi.");
      if (!(peakWeeks >= 1 && peakWeeks <= 8)) return setError("Il picco dura da 1 a 8 settimane.");
    }
    if (d.hasRace === "Sì") {
      if (!d.raceDate) return setError("Scrivi la data della gara A.");
      if (d.raceDate < today) return setError("La gara A deve essere in una data futura.");
    }
    const maxHours = d.maxHours ? Number(d.maxHours) : null;
    if (d.maxHours && !(maxHours! >= 3 && maxHours! <= 30)) return setError("Le ore massime a settimana vanno da 3 a 30.");
    saveSeason({ ...asked, start });
    scheduleCloudPush();
    onSaved();
  };

  const addStop = () => {
    if (!d.newFrom) return setError("Scrivi il primo giorno dello stop.");
    const to = d.newTo || d.newFrom;
    if (to < d.newFrom) return setError("La fine dello stop è prima dell'inizio.");
    set({ stops: [...d.stops, { from: d.newFrom, to, label: "", on: true }], newFrom: "", newTo: "" });
  };

  return (
    <section className="card max-w-xl p-5">
      <h2 className="text-lg font-medium">Programmazione della stagione</h2>
      <p className="mt-1 text-sm text-muted">Poche domande: da qui il piano settimana per settimana, con il carico che sale di quanto accetti tu.</p>
      {reading && <Note>Leggo da Intervals gare e vacanze già in calendario…</Note>}
      {!initial && prev && (
        <div className="mt-4 rounded-2xl p-4" style={{ background: "var(--background)" }}>
          <div className="text-sm font-medium">Hai cancellato il piano</div>
          <p className="mt-1 text-xs text-muted">Qui sotto ritrovi le risposte di prima: cambia quello che vuoi. Se ci hai ripensato, lo rimetti com&apos;era, con i giorni che avevi fissato.</p>
          <button
            type="button"
            onClick={() => {
              saveSeason(prev);
              scheduleCloudPush();
              onSaved();
            }}
            className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium"
            style={{ border: "1px solid var(--accent-ink)", color: "var(--accent-ink)" }}
          >
            Rimetti il piano di prima
          </button>
        </div>
      )}

      <Divider>Periodo di picco</Divider>
      <Label>Vuoi un periodo di forma al massimo (fino a 2 mesi)?</Label>
      <One options={["Sì", "No"]} value={d.hasPeak} onChange={(v) => set({ hasPeak: v as "Sì" | "No" })} />
      {d.hasPeak === "Sì" && (
        <>
          <Grid2>
            <Text label="Quando inizia" type="date" value={d.peakStart} onChange={(v) => set({ peakStart: v })} />
            <div>
              <Label>Quante settimane (massimo 8)</Label>
              <One options={["4", "6", "8"]} value={d.peakWeeks} onChange={(v) => set({ peakWeeks: v })} />
            </div>
          </Grid2>
        </>
      )}

      <Divider>Gara A</Divider>
      <Label>Hai una gara A in questa stagione?</Label>
      <One options={["Sì", "No"]} value={d.hasRace} onChange={(v) => set({ hasRace: v as "Sì" | "No" })} />
      {d.hasRace === "Sì" && (
        <Grid2>
          <Text label="Nome" placeholder="facoltativo" value={d.raceName} onChange={(v) => set({ raceName: v })} />
          <Text label="Data" type="date" value={d.raceDate} onChange={(v) => set({ raceDate: v })} />
          <Text label="Tipo" placeholder="es. Granfondo, XC" value={d.raceTipo} onChange={(v) => set({ raceTipo: v })} />
        </Grid2>
      )}
      {d.hasRace === "Sì" && <Note>Prima della gara c&apos;è un tapering di 2 settimane: meno volume, stessa intensità.</Note>}

      {inBase1 && (
        <>
          <Divider>Da dove parti</Divider>
          <Label>Base 1, le prime settimane tranquille, l&apos;hai già fatta?</Label>
          <Chip on={d.goOn} onClick={() => set({ goOn: true })}>
            Sì, vado avanti
          </Chip>
          <Chip on={!d.goOn} onClick={() => set({ goOn: false })}>
            No, parto da Base 1
          </Chip>
          <p className="mt-1 text-xs text-muted">
            {d.goOn
              ? `Questa settimana è già ${PHASE_INFO[phaseNow({ ...asked, start: onward }, today)].label}.`
              : `Settimane di Base 1 da fare, questa compresa: ${planFromToday(asked, today, null).weeks.filter((w) => w.phase === "base_1").length}.`}
          </p>
        </>
      )}

      <Divider>Dove ti alleni</Divider>
      <Label>Da lunedì a venerdì</Label>
      {PLACES.map(([p, label]) => (
        <Chip key={p} on={d.place === p} onClick={() => set({ place: p })}>
          {label}
        </Chip>
      ))}
      <p className="mt-1 text-xs text-muted">{placeHint(d.place, sheet?.ruliMax)}</p>

      <Divider>Carico</Divider>
      <Label>Quanto può salire il CTL ogni settimana di carico (ramp rate)</Label>
      <div>
        {RAMP_KEYS.map((k) => (
          <Chip key={k} on={d.ramp === k} onClick={() => set({ ramp: k })}>
            {RAMP_LABEL[k]}
          </Chip>
        ))}
      </div>
      <Grid2>
        <Text label="Ore massime in una settimana" type="number" placeholder="es. 8" value={d.maxHours} onChange={(v) => set({ maxHours: v })} />
        <div>
          <Label>Orizzonte del piano</Label>
          <div>
            {HORIZONS.map(([l, w]) => (
              <Chip key={w} on={d.horizon === w} onClick={() => set({ horizon: w })}>
                {l}
              </Chip>
            ))}
          </div>
        </div>
      </Grid2>

      <Divider>Giorni di stop</Divider>
      {d.stops.length === 0 && <p className="mt-2 text-xs text-muted">Nessuna vacanza o trasferta in calendario.</p>}
      <div className="mt-2">
        {d.stops.map((s, i) => (
          <Chip key={`${s.from}-${i}`} on={s.on} onClick={() => set({ stops: d.stops.map((x, j) => (j === i ? { ...x, on: !x.on } : x)) })}>
            {s.label ? `${s.label}: ` : ""}
            {fmtDay(s.from)}
            {s.to !== s.from ? `–${fmtDay(s.to)}` : ""}
          </Chip>
        ))}
      </div>
      <Grid2>
        <Text label="Aggiungi uno stop: dal" type="date" value={d.newFrom} onChange={(v) => set({ newFrom: v })} />
        <Text label="al" type="date" value={d.newTo} onChange={(v) => set({ newTo: v })} />
      </Grid2>
      <button type="button" onClick={addStop} className="mt-2 rounded-xl px-3 py-1.5 text-xs" style={{ border: "1px solid var(--border)" }}>
        Aggiungi
      </button>

      <Err text={error} />
      <div className="mt-6 flex gap-2">
        {initial && (
          <button type="button" onClick={onSaved} className="rounded-xl px-4 py-2 text-sm" style={{ border: "1px solid var(--border)" }}>
            Annulla
          </button>
        )}
        <button type="button" onClick={save} className="flex-1 rounded-xl px-4 py-2 text-sm font-medium" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}>
          Costruisci il piano
        </button>
      </div>
    </section>
  );
}

// ── Plan ─────────────────────────────────────────────────────────────────────────────────────────

function PlanView({ data, setup, onEdit }: { data: DashboardData; setup: SeasonSetup; onEdit: () => void }) {
  // Holidays, illness and injuries written on the Intervals.icu calendar (or by the chat) shape the plan at once.
  const life = useLife(data.today);
  const plan = useMemo(() => planFromToday(setup, data.today, data.status.ctl, life), [setup, data.today, data.status.ctl, life]);
  const sheet = useSheet();
  const placeId = useId();
  const [moved, setMoved] = useState(false);
  const setPlace = (place: WeekdayPlace) => {
    if (place === setup.weekdayPlace) return;
    saveSeason(withWeekdayPlace(setup, place, data.today));
    scheduleCloudPush();
    setMoved(true);
  };
  const stat = (label: string, value: string, hint?: string) => (
    <div className="rounded-xl px-3 py-2" style={{ background: "var(--background)" }}>
      <div className="text-xs text-muted">{label}</div>
      <div className="num text-lg font-medium">{value}</div>
      {hint && <div className="text-[11px] text-faint">{hint}</div>}
    </div>
  );
  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Il piano</h2>
          <button type="button" onClick={onEdit} className="rounded-full px-3 py-1 text-xs" style={{ border: "1px solid var(--border)" }}>
            Modifica
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("CTL oggi", String(Math.round(plan.ctlStart)))}
          {stat("CTL a fine picco", plan.ctlPeak !== null ? String(Math.round(plan.ctlPeak)) : "–", plan.peakWindow ? `${fmtDay(plan.peakWindow.start)} – ${fmtDay(plan.peakWindow.end)}` : "nessun picco")}
          {stat("Ramp rate", `+${String(RAMP_TARGET[setup.ramp]).replace(".", ",")}`, "CTL a settimana, di carico")}
          {stat("Settimane", String(plan.weeks.length), setup.raceA ? `gara A il ${fmtDay(setup.raceA.date)}` : "senza gara A")}
        </div>
        {/* Rulli or Outdoor in one tap (25 December 2026): the weeks below change at once. */}
        <div className="mt-3 rounded-xl px-3 py-2.5" style={{ background: "var(--background)" }}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span id={placeId} className="text-sm">
              Da lunedì a venerdì
            </span>
            <div role="group" aria-labelledby={placeId} className="flex gap-1.5">
              {PLACES.map(([p, label]) => {
                const on = setup.weekdayPlace === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPlace(p)}
                    className="min-h-11 rounded-full px-4 text-sm"
                    style={{ background: on ? "var(--accent-bg)" : "var(--surface)", color: on ? "var(--accent-ink)" : "var(--foreground)", border: `1px solid ${on ? "var(--accent-ink)" : "var(--border)"}`, fontWeight: on ? 600 : undefined }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mt-1.5 text-xs text-muted" role="status">
            {placeHint(setup.weekdayPlace, sheet?.ruliMax)}
            {moved && " Le proposte qui sotto sono già cambiate; le sedute già su Intervals restano come sono."}
          </p>
        </div>
        {plan.warnings.map((w) => (
          <Note key={w} tone="warning">
            {w}
          </Note>
        ))}
        <Note>
          È una mappa: ogni giorno si ricalcola con i tuoi dati veri, e il TSS di riferimento di una settimana non è un obbligo. Quello che fissi tu in una settimana resta com&apos;è.
        </Note>
      </section>

      {/* Version B, chosen on 10 November 2026: the weeks as tabs, each one day by day. */}
      <SeasonWeeks data={data} setup={setup} plan={plan} />
    </div>
  );
}

export default function Stagione() {
  return (
    <SectionPage id="stagione">
      {(data) => <SeasonBody data={data} />}
    </SectionPage>
  );
}

/** The season itself, without the page around it: the «Piano» page of the phone app shows it as its second view. */
export function SeasonBody({ data }: { data: DashboardData }) {
  const raw = useSyncExternalStore(subscribe, seasonSnapshot, () => "");
  const setup = useMemo(() => (raw ? loadSeason() : null), [raw]);
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // The season just cancelled, when its goal is still ahead: its answers and its phases carry over to the next one.
  const prev = useMemo(() => {
    const last = raw ? null : loadLastSeason();
    return last && seasonEnd(last) >= data.today ? last : null;
  }, [raw, data.today]);
  // The buttons that change view sit at the bottom of a long page: the new view is shown from its top (the form begins with
  // «Rimetti il piano di prima»). Only after a tap here: a season that arrives from another device moves nothing.
  const box = useRef<HTMLDivElement>(null);
  const tapped = useRef(false);
  const form = !setup || editing;
  useEffect(() => {
    if (!tapped.current) return;
    tapped.current = false;
    box.current?.scrollIntoView({ block: "start" });
  }, [form]);
  // Demo data: say what to do instead of a warning line (rules of A, 19 November 2026).
  if (data.source === "demo")
    return (
      <section className="card p-5">
        <h2 className="text-base font-semibold">La stagione si programma sui tuoi dati</h2>
        <p className="mt-1 text-sm text-muted">
          Ora vedi dati di prova. Collega Intervals.icu in Impostazioni: il piano parte dalla tua forma di oggi e arriva al picco nelle date che scegli.
        </p>
        <Link href="/impostazioni" className="mt-4 inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
          Apri Impostazioni
        </Link>
      </section>
    );
  if (!setup || editing)
    return (
      <div ref={box} className="scroll-mt-52">
        <SetupForm
          key={editing ? "edit" : "new"}
          data={data}
          initial={setup}
          prev={prev}
          onSaved={() => {
            tapped.current = true;
            setEditing(false);
          }}
        />
      </div>
    );
  return (
    <div ref={box} className="scroll-mt-52 space-y-4">
      <PlanView data={data} setup={setup} onEdit={() => setEditing(true)} />
      {/* Until 25 December 2026 one tap here lost the season, without a question. */}
      {cancelling ? (
        <section className="card p-4" role="group" aria-label="Conferma: cancellare il piano">
          <h2 className="text-sm font-medium">Cancellare il piano?</h2>
          <p className="mt-1 text-xs text-muted">
            Le tue risposte restano e il piano nuovo va avanti da qui, senza ripartire da Base 1. I giorni che hai fissato tornano solo con «Rimetti il piano di prima»; quello che è già su Intervals resta.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setCancelling(false);
                tapped.current = true;
                clearSeason();
                scheduleCloudPush(2000, { seasonCleared: true });
              }}
              className="min-h-11 rounded-full px-4 text-sm font-medium"
              style={{ background: "var(--critical-bg)", color: "var(--critical-ink)" }}
            >
              Sì, cancella
            </button>
            <button type="button" onClick={() => setCancelling(false)} className="min-h-11 rounded-full px-4 text-sm" style={{ border: "1px solid var(--border)" }}>
              No, tienilo
            </button>
          </div>
        </section>
      ) : (
        <button type="button" onClick={() => setCancelling(true)} className="inline-flex min-h-11 items-center text-xs text-faint underline">
          Cancella il piano e ricomincia
        </button>
      )}
    </div>
  );
}
