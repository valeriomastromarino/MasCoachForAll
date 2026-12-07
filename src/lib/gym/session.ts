// The gym session, one exercise at a time (layout A «Guidata», 7 December 2026). Pure: the screen keeps the state, calls
// these functions with the time and saves the result on the device after every change.
//
// The flow of a set: «work» (the athlete lifts, then taps «Serie fatta») → «rest» (countdown, then the next set comes by
// itself). A held exercise (plank) has a «hold» phase in between: «Avvia» starts the seconds, the set is logged at the end.
import { exerciseById, type GymExercise, type GymItem, type GymPlan } from "./exercises";

/** What was used last time for each exercise: the next session starts from there. */
export type LastLoads = Record<string, { kg: number; reps?: number; secs?: number; date?: string }>;

export type GymSet = { ex: string; item: number; set: number; reps: number | null; secs: number | null; kg: number | null; at: number };

export type GymPhase = "work" | "hold" | "rest" | "done";

export type GymSession = {
  v: 1;
  id: string;
  planId: string;
  /** The «Pesi» (or Pilates) event of the calendar this session was started from: the activity is paired with it. */
  eventId: string | null;
  /** Its type (WeightTraining or Pilates): the activity gets the same. */
  eventType: string | null;
  startedAt: number;
  /** Exercise (index in the plan) and set (0-based) on screen. */
  item: number;
  set: number;
  phase: GymPhase;
  /** Start and end of the rest or of the hold, in ms. */
  from: number | null;
  until: number | null;
  /** Values of the set on screen, changed with − / +. */
  reps: number;
  secs: number;
  kg: number;
  log: GymSet[];
  finishedAt: number | null;
};

const exOf = (plan: GymPlan, i: number): { item: GymItem; ex: GymExercise } => {
  const item = plan.items[i];
  const ex = exerciseById(item.ex);
  if (!ex) throw new Error(`Esercizio sconosciuto: ${item.ex}`);
  return { item, ex };
};

/** Reps, seconds and kilos proposed for an exercise: the plan's, with the kilos used last time. */
export function valuesFor(plan: GymPlan, i: number, last: LastLoads): Pick<GymSession, "reps" | "secs" | "kg"> {
  const { item, ex } = exOf(plan, i);
  return {
    reps: item.reps ?? 0,
    secs: item.secs ?? 0,
    kg: ex.load === "kg" ? (last[ex.id]?.kg ?? item.kg ?? 0) : 0,
  };
}

/** Values for an exercise coming back in the same session: those of its last set, otherwise the proposed ones. */
export function valuesIn(plan: GymPlan, s: Pick<GymSession, "log">, i: number, last: LastLoads): Pick<GymSession, "reps" | "secs" | "kg"> {
  const base = valuesFor(plan, i, last);
  const prev = [...s.log].reverse().find((l) => l.item === i);
  if (!prev) return base;
  return { reps: prev.reps ?? base.reps, secs: prev.secs ?? base.secs, kg: prev.kg ?? base.kg };
}

export function startSession(plan: GymPlan, o: { id: string; now: number; eventId?: string | null; eventType?: string | null; last?: LastLoads }): GymSession {
  return {
    v: 1,
    id: o.id,
    planId: plan.id,
    eventId: o.eventId ?? null,
    eventType: o.eventType ?? null,
    startedAt: o.now,
    item: 0,
    set: 0,
    phase: "work",
    from: null,
    until: null,
    ...valuesFor(plan, 0, o.last ?? {}),
    log: [],
    finishedAt: null,
  };
}

export const setsDone = (log: GymSet[], item: number): number => log.filter((l) => l.item === item).length;

/** The first set still to do, looking from exercise `from` onwards and then from the start (an exercise skipped comes back at the end). */
export function nextPending(plan: GymPlan, log: GymSet[], from: number): { item: number; set: number } | null {
  const n = plan.items.length;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    const done = setsDone(log, i);
    if (done < plan.items[i].sets) return { item: i, set: done };
  }
  return null;
}

/** The next exercise after the one on screen (for «Poi …»), null when this is the last one left. */
export function nextExercise(plan: GymPlan, s: GymSession): number | null {
  const n = plan.items.length;
  for (let k = 1; k < n; k++) {
    const i = (s.item + k) % n;
    if (setsDone(s.log, i) < plan.items[i].sets) return i;
  }
  return null;
}

function logSet(plan: GymPlan, s: GymSession, now: number, secs?: number): GymSession {
  const { ex } = exOf(plan, s.item);
  const entry: GymSet = {
    ex: ex.id,
    item: s.item,
    set: s.set,
    reps: ex.mode === "reps" ? s.reps : null,
    secs: ex.mode === "hold" ? Math.max(1, Math.round(secs ?? s.secs)) : null,
    kg: ex.load === "kg" ? s.kg : null,
    at: now,
  };
  const log = [...s.log, entry];
  if (!nextPending(plan, log, s.item)) return { ...s, log, phase: "done", from: null, until: null, finishedAt: now };
  const rest = plan.items[s.item].rest;
  return { ...s, log, phase: "rest", from: now, until: now + rest * 1000 };
}

/** End of the rest: the next set to do, with the values of the set just done if it is the same exercise. */
function advance(plan: GymPlan, s: GymSession, last: LastLoads, now: number): GymSession {
  const next = nextPending(plan, s.log, s.item);
  if (!next) return { ...s, phase: "done", from: null, until: null, finishedAt: s.finishedAt ?? now };
  const same = next.item === s.item;
  return { ...s, item: next.item, set: next.set, phase: "work", from: null, until: null, ...(same ? {} : valuesIn(plan, s, next.item, last)) };
}

/** The big button: «Serie fatta», «Avvia 40″» for a held exercise, «Fatto» to end a hold early. */
export function primary(plan: GymPlan, s: GymSession, now: number): GymSession {
  if (s.phase === "work") {
    if (exOf(plan, s.item).ex.mode === "hold") return { ...s, phase: "hold", from: now, until: now + s.secs * 1000 };
    return logSet(plan, s, now);
  }
  if (s.phase === "hold") return logSet(plan, s, now, (now - (s.from ?? now)) / 1000);
  return s;
}

/** Called every fraction of a second: ends a hold or a rest whose time is up. */
export function tick(plan: GymPlan, s: GymSession, now: number, last: LastLoads = {}): GymSession {
  if (s.phase === "hold" && s.until !== null && now >= s.until) return logSet(plan, s, now, s.secs);
  if (s.phase === "rest" && s.until !== null && now >= s.until) return advance(plan, s, last, now);
  return s;
}

export function skipRest(plan: GymPlan, s: GymSession, now: number, last: LastLoads = {}): GymSession {
  return s.phase === "rest" ? advance(plan, s, last, now) : s;
}

/** − 15″ / + 15″ on the rest (never before it started). */
export function changeRest(s: GymSession, deltaSecs: number): GymSession {
  if (s.phase !== "rest" || s.until === null || s.from === null) return s;
  return { ...s, until: Math.max(s.from, s.until + deltaSecs * 1000) };
}

const LIMITS = { reps: [1, 50, 1], secs: [5, 300, 5] } as const;

/** − / + on the reps (or seconds) and on the kilos of the set on screen. */
export function adjust(plan: GymPlan, s: GymSession, field: "reps" | "secs" | "kg", dir: 1 | -1): GymSession {
  if (s.phase !== "work") return s;
  if (field === "kg") {
    const step = exOf(plan, s.item).ex.step || 1;
    const kg = Math.round(Math.min(500, Math.max(0, s.kg + dir * step)) * 100) / 100;
    return { ...s, kg };
  }
  const [min, max, step] = LIMITS[field];
  return { ...s, [field]: Math.min(max, Math.max(min, s[field] + dir * step)) };
}

/** A tap on the dots at the top: go to another exercise (its first set not done; a finished one can be done again). */
export function goTo(plan: GymPlan, s: GymSession, i: number, last: LastLoads = {}): GymSession {
  if (s.phase === "done" || i < 0 || i >= plan.items.length || (i === s.item && s.phase === "work")) return s;
  const set = Math.min(setsDone(s.log, i), plan.items[i].sets - 1);
  return { ...s, item: i, set, phase: "work", from: null, until: null, ...valuesIn(plan, s, i, last) };
}

export function finish(s: GymSession, now: number): GymSession {
  return s.finishedAt ? s : { ...s, phase: "done", from: null, until: null, finishedAt: now };
}

/** A session left open (app closed, phone in the bag) can be taken up again for 6 hours. */
export function resumable(s: GymSession | null, planId: string, now: number): boolean {
  return !!s && s.v === 1 && s.planId === planId && !s.finishedAt && now - s.startedAt < 6 * 3600_000;
}

// ── Numbers and text ────────────────────────────────────────────────────────────────────────────────

export const kgText = (kg: number): string => (Number.isInteger(kg) ? String(kg) : kg.toFixed(kg * 10 === Math.round(kg * 10) ? 1 : 2).replace(".", ","));

/** «8 × 60 kg», «40″», «10 per lato» for one set or a group of equal sets. */
function setText(ex: GymExercise, l: Pick<GymSet, "reps" | "secs" | "kg">): string {
  const side = sideText(ex) ? ` ${sideText(ex)}` : "";
  const amount = ex.mode === "hold" ? `${l.secs}″` : `${l.reps}`;
  const load = ex.load === "kg" ? (l.kg ? ` · ${kgText(l.kg)} kg` : " · corpo libero") : "";
  return `${amount}${side}${load}`;
}

/** «Per gamba» / «per lato» for the screen. */
export function sideText(ex: GymExercise): string | null {
  if (!ex.perSide) return null;
  return ex.mode === "reps" && (ex.id.includes("bulgar") || ex.id === "step-up") ? "per gamba" : "per lato";
}

export type GymLine = { name: string; text: string };

/** What was done, exercise by exercise in the plan's order: equal sets grouped («4 × 8 · 60 kg»). */
export function doneLines(plan: GymPlan, s: GymSession): GymLine[] {
  const out: GymLine[] = [];
  plan.items.forEach((_, i) => {
    const sets = s.log.filter((l) => l.item === i);
    if (!sets.length) return;
    const { ex } = exOf(plan, i);
    const texts = sets.map((l) => setText(ex, l));
    let text = `${sets.length} × ${texts[0]}`;
    if (!texts.every((t) => t === texts[0])) {
      // Different sets one by one, short: «6×60 · 6×62,5 kg», «40″ · 32″».
      const loaded = ex.load === "kg" && sets.some((l) => l.kg);
      const one = sets.map((l) => (ex.mode === "hold" ? `${l.secs}″` : loaded ? `${l.reps}×${kgText(l.kg ?? 0)}` : `${l.reps}`));
      const side = sideText(ex);
      text = `${one.join(" · ")}${loaded ? " kg" : ""}${side ? ` ${side}` : ""}`;
    }
    out.push({ name: ex.name, text });
  });
  return out;
}

export type GymSummary = { secs: number; sets: number; plannedSets: number; kg: number; lines: GymLine[] };

export function summary(plan: GymPlan, s: GymSession, now: number): GymSummary {
  const kg = s.log.reduce((t, l) => {
    const ex = exerciseById(l.ex);
    return t + (l.kg && l.reps ? l.kg * l.reps * (ex?.perSide ? 2 : 1) : 0);
  }, 0);
  return {
    secs: Math.max(0, Math.round(((s.finishedAt ?? now) - s.startedAt) / 1000)),
    sets: s.log.length,
    plannedSets: plan.items.reduce((t, i) => t + i.sets, 0),
    kg: Math.round(kg),
    lines: doneLines(plan, s),
  };
}

/** Text of the activity on Intervals.icu. */
export function describe(plan: GymPlan, s: GymSession, now: number): string {
  const sum = summary(plan, s, now);
  const head = `${plan.name} · ${sum.sets} serie su ${sum.plannedSets}${sum.kg ? ` · ${sum.kg.toLocaleString("it-IT")} kg sollevati` : ""}`;
  return [head, "", ...sum.lines.map((l) => `- ${l.name}: ${l.text}`), "", "Registrata con MasCoach"].join("\n");
}

/** Kilos (and reps or seconds) of the last set of every exercise done: the next session starts from them. */
export function lastLoads(s: GymSession, before: LastLoads, date: string): LastLoads {
  const out: LastLoads = { ...before };
  for (const l of s.log) {
    const ex = exerciseById(l.ex);
    if (!ex) continue;
    out[l.ex] = { kg: l.kg ?? 0, ...(l.reps !== null ? { reps: l.reps } : {}), ...(l.secs !== null ? { secs: l.secs } : {}), date };
  }
  return out;
}
