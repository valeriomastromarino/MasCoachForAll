// «Tendenze» (Analisi, 1 December 2026, version A chosen by the athlete from docs/anteprime-novita-2026-12-01.html):
// three questions a coach asks over the months, each answered in one line above its chart.
//  1. Is the aerobic base getting better?   → Pw:HR decoupling of the long endurance rides (Friel: under 5% = solid).
//  2. Am I stronger than a year ago?         → best powers of the last 84 days against the same 84 days a year earlier.
//  3. Will I be ready for the peak?          → CTL done so far and CTL the Season plan leads to, with a band for missed sessions.
// Pure functions: the page only draws what comes out of here.
import type { DashboardData } from "./dashboard";
import type { EfficiencyRide } from "./insights";
import type { MmpPoint } from "./physio/criticalPower";
import type { SeasonPlan } from "./training/season";
import { addDays } from "./dates";

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (x: number) => Math.round(x * 10) / 10;

// ── 1. Aerobic base ──────────────────────────────────────────────────────────────────────────────────

/** Long rides only: decoupling says little on a ride of one hour. */
export const DECOUPLING_MIN_MINUTES = 120;
/** Friel: under 5% the aerobic base holds the duration. */
export const DECOUPLING_OK = 5;
/**
 * Values outside this range say more about the ride than about the athlete: on real rides
 * hilly loops, MTB and rides with a harder second half gave −16% to +24%. A steady long ride sits between −5% and +15%.
 */
export const DECOUPLING_RANGE = [-5, 15] as const;
/** How many rides the trend line averages. */
const DECOUPLING_AVG_OF = 3;

export type DecouplingPoint = { id: string; date: string; name: string; minutes: number; decoupling: number; avg: number };

export type DecouplingTrend = {
  points: DecouplingPoint[];
  /** Long rides left out because their value was outside DECOUPLING_RANGE. */
  skipped: number;
  /** Mean of the last three long rides (null without any). */
  now: number | null;
  /** Mean of the first three of the window: null with fewer than six rides, too few for a trend. */
  then: number | null;
  verdict: "solida" | "migliora" | "peggiora" | "stabile" | "da-costruire" | "pochi-dati";
  headline: string;
};

export function decouplingTrend(rides: EfficiencyRide[]): DecouplingTrend {
  const all = rides.filter((r) => r.minutes >= DECOUPLING_MIN_MINUTES && r.decoupling !== null && Number.isFinite(r.decoupling));
  const long = all.filter((r) => r.decoupling! >= DECOUPLING_RANGE[0] && r.decoupling! <= DECOUPLING_RANGE[1]);
  const skipped = all.length - long.length;
  const points: DecouplingPoint[] = long.map((r, i) => ({
    id: r.id,
    date: r.date,
    name: r.name,
    minutes: Math.round(r.minutes),
    decoupling: r.decoupling!,
    avg: round1(avg(long.slice(Math.max(0, i - DECOUPLING_AVG_OF + 1), i + 1).map((x) => x.decoupling!))),
  }));
  if (!points.length) return { points, skipped, now: null, then: null, verdict: "pochi-dati", headline: "Ancora nessuna uscita lunga in Z2 da leggere" };
  const now = points.at(-1)!.avg;
  const then = points.length >= DECOUPLING_AVG_OF * 2 ? round1(avg(points.slice(0, DECOUPLING_AVG_OF).map((p) => p.decoupling))) : null;
  const delta = then === null ? 0 : now - then;
  let verdict: DecouplingTrend["verdict"];
  let headline: string;
  if (then !== null && delta <= -1) {
    verdict = "migliora";
    headline = now <= DECOUPLING_OK ? "Il cuore regge meglio nelle lunghe: base solida" : "Il cuore regge meglio nelle lunghe";
  } else if (then !== null && delta >= 1) {
    verdict = "peggiora";
    headline = "Nelle lunghe il cuore deriva più di prima";
  } else if (now <= DECOUPLING_OK) {
    verdict = "solida";
    headline = "Base aerobica solida: il cuore regge le lunghe";
  } else if (then !== null) {
    verdict = "stabile";
    headline = "Base stabile, ma sopra il 5%: servono più lunghe in Z2";
  } else {
    verdict = "da-costruire";
    headline = "Sopra il 5%: la base va ancora costruita";
  }
  if (points.length < DECOUPLING_AVG_OF && verdict !== "peggiora") headline += ` (${points.length === 1 ? "una sola uscita" : "solo due uscite"})`;
  return { points, skipped, now, then, verdict, headline };
}

// ── 2. Power curve against a year ago ────────────────────────────────────────────────────────────────

/** The durations shown under the chart: sprint, anaerobic, VO2max, threshold. */
export const CURVE_MARKS = [
  { secs: 5, label: '5"', name: "sprint" },
  { secs: 60, label: "1'", name: "1'" },
  { secs: 300, label: "5'", name: "5'" },
  { secs: 1200, label: "20'", name: "20'" },
] as const;
/** Below this change (either way) a duration is "the same as a year ago". */
const SAME_PCT = 2;

export type CurveMark = { secs: number; label: string; now: number | null; yearAgo: number | null; delta: number | null };
export type CurveRow = { secs: number; now: number | null; yearAgo: number | null };
export type CurveCompare = { rows: CurveRow[]; marks: CurveMark[]; hasYearAgo: boolean; headline: string };

/** Watts at exactly `secs`, or at the nearest duration within 10% (Intervals' curves skip some seconds). */
function wattsAt(mmp: MmpPoint[], secs: number): number | null {
  let best: MmpPoint | null = null;
  for (const p of mmp) if (!best || Math.abs(p.secs - secs) < Math.abs(best.secs - secs)) best = p;
  return best && Math.abs(best.secs - secs) <= secs * 0.1 ? Math.round(best.watts) : null;
}

const joinIt = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`);
/** «sullo sprint e 1'», «su 5' e 20'». */
const su = (xs: string[]) => `${xs[0] === "sprint" ? "sullo" : "su"} ${joinIt(xs)}`;

export function curveCompare(now: MmpPoint[], yearAgo: MmpPoint[] = []): CurveCompare {
  const secs = [...new Set([...now, ...yearAgo].map((p) => p.secs))].filter((s) => s >= 1 && s <= 3600).sort((a, b) => a - b);
  const byNow = new Map(now.map((p) => [p.secs, Math.round(p.watts)]));
  const byOld = new Map(yearAgo.map((p) => [p.secs, Math.round(p.watts)]));
  const rows = secs.map((s) => ({ secs: s, now: byNow.get(s) ?? null, yearAgo: byOld.get(s) ?? null }));
  const marks = CURVE_MARKS.map((m) => {
    const a = wattsAt(now, m.secs);
    const b = wattsAt(yearAgo, m.secs);
    return { secs: m.secs, label: m.label, now: a, yearAgo: b, delta: a !== null && b !== null ? a - b : null };
  });
  const hasYearAgo = marks.some((m) => m.yearAgo !== null);
  if (!now.length) return { rows, marks, hasYearAgo, headline: "Nessuna uscita con potenza negli ultimi 84 giorni" };
  if (!hasYearAgo) return { rows, marks, hasYearAgo, headline: "Un anno fa non c'erano uscite con potenza da confrontare" };
  const moved = marks.filter((m) => m.delta !== null && m.yearAgo).map((m, i) => ({ ...m, name: CURVE_MARKS[i].name, pct: (m.delta! / m.yearAgo!) * 100 }));
  const up = moved.filter((m) => m.pct >= SAME_PCT).map((m) => m.name);
  const down = moved.filter((m) => m.pct <= -SAME_PCT).map((m) => m.name);
  let headline: string;
  if (up.length && down.length) headline = `Meglio di un anno fa ${su(up)}, peggio ${su(down)}`;
  else if (up.length === moved.length) headline = "Più forte di un anno fa su tutte le durate";
  else if (up.length) headline = `Più forte di un anno fa ${su(up)}`;
  else if (down.length) headline = `Sotto un anno fa ${su(down)}`;
  else headline = "Come un anno fa";
  return { rows, marks, hasYearAgo, headline: headline.charAt(0).toUpperCase() + headline.slice(1) };
}

// ── 3. CTL towards the peak ──────────────────────────────────────────────────────────────────────────

/** The band below the plan: what the CTL becomes if one session in five is skipped (80% of the planned load). */
export const MISSED_SHARE = 0.2;
/** Weeks of CTL done shown before today. */
const PAST_WEEKS = 12;
const K7 = (41 / 42) ** 7;

export type CtlRow = { date: string; done: number | null; plan: number | null; band: [number, number] | null };
export type CtlProjection = {
  rows: CtlRow[];
  today: string;
  /** First day of the peak window, if the Season has one. */
  peakStart: string | null;
  /** CTL at the start of the peak: following the plan, and with one session in five skipped. */
  atPeak: number | null;
  atPeakLow: number | null;
  /** CTL at the end of the plan (no peak window). */
  atEnd: number | null;
  endDate: string | null;
  hasPlan: boolean;
  headline: string;
};

/** `peakDay`: the day the athlete gave for the peak (the plan's window starts on that week's Monday). */
export function ctlProjection(pmc: DashboardData["pmc"], plan: SeasonPlan | null, today: string, fmtDay: (iso: string) => string, peakDay?: string | null): CtlProjection {
  const byDate = new Map(pmc.map((p) => [p.date, p.ctl]));
  const last = pmc.filter((p) => p.date <= today).at(-1);
  const ctlNow = last?.ctl ?? null;
  const rows: CtlRow[] = [];
  for (let w = PAST_WEEKS; w >= 1; w--) {
    const d = addDays(today, -7 * w);
    const v = byDate.get(d);
    if (v !== undefined) rows.push({ date: d, done: round1(v), plan: null, band: null });
  }
  if (ctlNow !== null) rows.push({ date: today, done: round1(ctlNow), plan: round1(ctlNow), band: [round1(ctlNow), round1(ctlNow)] });

  const weeks = (plan?.weeks ?? []).filter((w) => w.end > today);
  if (!weeks.length || ctlNow === null) {
    return { rows, today, peakStart: null, atPeak: null, atPeakLow: null, atEnd: null, endDate: null, hasPlan: false, headline: plan ? "Fitness di oggi: la Stagione non ha settimane davanti" : "Imposta la Stagione per vedere dove arrivi" };
  }
  // The plan's own CTL at the end of each week; the low line runs the same weeks at 80% of the load.
  let low = ctlNow;
  for (const w of weeks) {
    const daysLeft = w.start <= today ? Math.max(1, Math.round((Date.parse(w.end) - Date.parse(today)) / 86400000)) : 7;
    const load = (w.tssTarget * (1 - MISSED_SHARE)) / 7;
    low = load + (low - load) * (daysLeft === 7 ? K7 : (41 / 42) ** daysLeft);
    const hi = w.ctlEnd;
    rows.push({ date: w.end, done: null, plan: round1(hi), band: [round1(Math.min(low, hi)), round1(hi)] });
  }
  const peakStart = plan?.peakWindow?.start ?? null;
  const atPeakRow = peakStart ? rows.find((r) => r.plan !== null && r.date >= peakStart) ?? null : null;
  const endRow = rows.at(-1)!;
  if (peakStart && atPeakRow) {
    const hi = Math.round(atPeakRow.plan!);
    const lo = Math.round(atPeakRow.band![0]);
    const diff = hi - Math.round(ctlNow);
    return {
      rows,
      today,
      peakStart,
      atPeak: hi,
      atPeakLow: lo,
      atEnd: null,
      endDate: endRow.date,
      hasPlan: true,
      headline: `Al picco (${fmtDay(peakDay ?? peakStart)}) arrivi a ${hi} (${diff >= 0 ? "+" : ""}${diff} da oggi) se tieni il piano`,
    };
  }
  const end = Math.round(endRow.plan!);
  return { rows, today, peakStart, atPeak: null, atPeakLow: null, atEnd: end, endDate: endRow.date, hasPlan: true, headline: `Fine della Stagione (${fmtDay(endRow.date)}): fitness ${end} se tieni il piano` };
}
