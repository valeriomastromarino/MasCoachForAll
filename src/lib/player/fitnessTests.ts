// Guided FTP tests on the trainer (1 December 2026, «Test FTP guidato» of docs/anteprime-novita-2026-12-01.html).
// Three protocols the player runs like any workout, plus the result read from the recorded seconds:
//  - rampa: +20 W a minute until the legs give up (ERG). The ramp ends by itself when the cadence falls. MAP and FTP with
//    its range from rampFtp (MAP fraction and heart-rate deflection), the same analysis as the Test page;
//  - 20 minuti: the classic test, ridden in resistance (the athlete paces it). FTP = 95% of the 20' average;
//  - cp: 3' and 12' all out, 20' apart (resistance). CP and W′ from the two efforts (Monod, two points).
// Pure: the engine (components/player/engine.ts) only asks `rampShouldEnd` every second and the end screen calls `testOutcome`.
import { bestAverage, hrDeflection, type HrPowerPoint, rampFtp } from "../physio/fitnessTest";
import type { RawStep } from "../workout";
import type { Recording } from "./recording";
import { buildTimeline, type PlayerStep, type PlayerWorkout, totalSecs } from "./timeline";

export type TestKind = "rampa" | "20" | "cp";

export const TEST_IDS: Record<TestKind, string> = { rampa: "test-rampa", "20": "test-20", cp: "test-cp" };
export const isTestId = (id: string | null | undefined): boolean => !!id && Object.values(TEST_IDS).includes(id);
export const testKindOf = (id: string): TestKind | null => (Object.entries(TEST_IDS).find(([, v]) => v === id)?.[0] as TestKind | undefined) ?? null;

/** Watts added every minute of the ramp. */
export const RAMP_STEP_W = 20;
const RAMP_STEP_SECS = 60;
/** Steps of the ramp: up to 1.8 × FTP (nobody passes it: a MAP is about 1.3 × FTP), between 12 and 40. */
const rampSteps_ = (ftp: number) => Math.min(40, Math.max(12, Math.ceil((ftp * 1.8 - rampStart(ftp)) / RAMP_STEP_W) + 1));
/** The ramp ends after this many seconds with the cadence under RAMP_END_CADENCE (or the power far under the target). */
export const RAMP_END_SECS = 5;
export const RAMP_END_CADENCE = 60;
const RAMP_END_POWER = 0.75;

export type TestInfo = { kind: TestKind; name: string; minutes: string; what: string; gives: string; best: string };

export const TEST_INFO: Record<TestKind, TestInfo> = {
  rampa: {
    kind: "rampa",
    name: "Rampa",
    minutes: "circa 25 minuti",
    what: `+${RAMP_STEP_W} W al minuto fino allo sfinimento, in ERG. Finisce da solo quando la cadenza crolla.`,
    gives: "MAP e FTP stimata con il suo margine",
    best: "Il più facile da fare bene: non serve saper dosare.",
  },
  "20": {
    kind: "20",
    name: "20 minuti",
    minutes: "circa 60 minuti",
    what: "Apertura di 5', recupero, poi 20' a tutta a ritmo uniforme, in resistenza (lo dosi tu).",
    gives: "FTP = 95% della media dei 20'",
    best: "Il classico: serve saper partire piano e chiudere forte.",
  },
  cp: {
    kind: "cp",
    name: "Potenza critica 3' + 12'",
    minutes: "circa 70 minuti",
    what: "3' a tutta, 20' facili, 12' a tutta, in resistenza.",
    gives: "potenza critica (≈ FTP) e W′, la riserva sopra soglia",
    best: "Il più completo: corregge anche il W′.",
  },
};

const round10 = (x: number) => Math.round(x / 10) * 10;

/** The ramp starts where it is easy for everyone: 40% of the FTP, at least 80 W. */
export function rampStart(ftp: number): number {
  return Math.max(80, round10(ftp * 0.4));
}

function rampSteps(ftp: number): RawStep[] {
  const start = rampStart(ftp);
  return [
    { text: "Riscaldamento: agile, cadenza 85-95", duration: 480, ramp: true, power: { start: 45, end: 60, units: "%ftp" } },
    { text: "Preparati: tra poco parte la rampa", duration: 120, power: { value: 50, units: "%ftp" } },
    ...Array.from({ length: rampSteps_(ftp) }, (_, i) => ({
      text: i < 6 ? "Rampa: facile, cadenza sopra 90" : i < 10 ? "Rampa: tieni la cadenza sopra 90" : "Rampa: tieni duro, finisce quando la cadenza crolla",
      duration: RAMP_STEP_SECS,
      power: { value: start + RAMP_STEP_W * i, units: "w" },
    })),
    { text: "Defaticamento: pedala piano", duration: 480, power: { value: 45, units: "%ftp" } },
  ];
}

function twentySteps(): RawStep[] {
  return [
    { text: "Riscaldamento", duration: 600, ramp: true, power: { start: 50, end: 70, units: "%ftp" } },
    { text: "Agile: 3 volte 1' a cadenza 100", duration: 300, power: { value: 65, units: "%ftp" } },
    { text: "Apertura: 5' forte ma non a tutta", duration: 300, power: { value: 105, units: "%ftp" } },
    { text: "Recupero: facile prima del test", duration: 600, power: { value: 55, units: "%ftp" } },
    { text: "Test 20': parti piano, uniforme, chiudi forte", duration: 1200, power: { value: 100, units: "%ftp" } },
    { text: "Defaticamento", duration: 600, power: { value: 50, units: "%ftp" } },
  ];
}

function cpSteps(): RawStep[] {
  return [
    { text: "Riscaldamento", duration: 900, ramp: true, power: { start: 50, end: 75, units: "%ftp" } },
    { text: "Facile prima dello sforzo", duration: 300, power: { value: 60, units: "%ftp" } },
    { text: "3' a tutta: il massimo che tieni per 3 minuti", duration: 180, power: { value: 125, units: "%ftp" } },
    { text: "Recupero: 20' facili", duration: 1200, power: { value: 50, units: "%ftp" } },
    { text: "12' a tutta: uniforme, chiudi forte", duration: 720, power: { value: 105, units: "%ftp" } },
    { text: "Defaticamento", duration: 600, power: { value: 50, units: "%ftp" } },
  ];
}

/** Which steps are ridden «a tutta» in resistance (the athlete decides the power), by protocol. */
const FREE_LABEL = /^(Apertura|Test 20'|3' a tutta|12' a tutta)/;

/** One of the three tests as the player runs it; `ftp` = the trainer FTP. */
export function testWorkout(kind: TestKind, ftp: number | null, today: string, eventId?: string): PlayerWorkout {
  const f = ftp || 200;
  const raw = kind === "rampa" ? rampSteps(f) : kind === "20" ? twentySteps() : cpSteps();
  const steps: PlayerStep[] = buildTimeline(raw, f).map((s) => ({
    ...s,
    free: kind !== "rampa" && FREE_LABEL.test(s.label ?? "") ? true : undefined,
    rampTest: kind === "rampa" && (s.label ?? "").startsWith("Rampa") ? true : undefined,
  }));
  const info = TEST_INFO[kind];
  return {
    id: eventId ?? TEST_IDS[kind],
    name: `Test ${info.name.toLowerCase()}`,
    date: today,
    ftp: f,
    description: `${info.what} Dà ${info.gives}. Fallo da riposato: un giorno verde, niente qualità il giorno prima.`,
    steps,
    totalSecs: totalSecs(steps),
    test: kind,
  };
}

/** A test planned on Intervals.icu by the app is recognised by its name, and runs with the built-in protocol. */
export const TEST_EVENT_NAMES: Record<TestKind, string> = { rampa: "Test rampa (MasCoach)", "20": "Test 20 minuti (MasCoach)", cp: "Test CP 3'+12' (MasCoach)" };
export function testKindOfName(name: string | null | undefined): TestKind | null {
  return (Object.entries(TEST_EVENT_NAMES).find(([, v]) => v === name?.trim())?.[0] as TestKind | undefined) ?? null;
}

/** The workout text for Intervals.icu (so the calendar and the Garmin show the test too). */
export function testIntervalsText(kind: TestKind, ftp: number): string {
  if (kind === "rampa") {
    const start = rampStart(ftp);
    const ramp = Array.from({ length: 20 }, (_, i) => `- 1m ${start + RAMP_STEP_W * i}w`).join("\n");
    return `Riscaldamento\n- 8m ramp 45-60%\n- 2m 50%\n\nRampa (finisce quando la cadenza crolla)\n${ramp}\n\nDefaticamento\n- 8m 45%`;
  }
  if (kind === "20") return "Riscaldamento\n- 10m ramp 50-70%\n- 5m 65% 100rpm\n\nApertura\n- 5m 105%\n- 10m 55%\n\nTest 20'\n- 20m 100%\n\nDefaticamento\n- 10m 50%";
  return "Riscaldamento\n- 15m ramp 50-75%\n- 5m 60%\n\n3' a tutta\n- 3m 125%\n- 20m 50%\n\n12' a tutta\n- 12m 105%\n\nDefaticamento\n- 10m 50%";
}

// ── During the ramp ─────────────────────────────────────────────────────────────────────────────

/** Seconds in a row the athlete is failing the ramp: low cadence (or, without cadence, power far under the target). */
export function rampFailing(prevSecs: number, cadence: number | null, power: number | null, target: number): number {
  const failing = cadence !== null ? cadence < RAMP_END_CADENCE : power !== null && power < target * RAMP_END_POWER;
  return failing ? prevSecs + 1 : 0;
}

export const rampShouldEnd = (failingSecs: number) => failingSecs >= RAMP_END_SECS;

// ── The result ──────────────────────────────────────────────────────────────────────────────────

export type TestOutcome =
  | { ok: false; kind: TestKind; why: string }
  | {
      ok: true;
      kind: TestKind;
      /** Trainer FTP measured, with its range. */
      ftp: number;
      low: number;
      high: number;
      /** What the number comes from, in short lines. */
      lines: string[];
      map?: number;
      cp?: number;
      wPrimeKj?: number;
    };

const round5 = (x: number) => Math.round(x / 5) * 5;

export function testOutcome(kind: TestKind, rec: Recording, ftp: number, hrMax: number | null): TestOutcome {
  const power = rec.samples.map((s) => s.power);
  if (kind === "rampa") {
    const start = rampStart(ftp);
    const byTarget = new Map<number, { secs: number; hr: number[] }>();
    for (const s of rec.samples) {
      if (s.target === null || s.target < start || (s.target - start) % RAMP_STEP_W !== 0) continue;
      const g = byTarget.get(s.target) ?? { secs: 0, hr: [] };
      g.secs++;
      if (s.hr !== null) g.hr.push(s.hr);
      byTarget.set(s.target, g);
    }
    const reached = [...byTarget].filter(([, g]) => g.secs >= 5).map(([w]) => w);
    if (reached.length < 4) return { ok: false, kind, why: "La rampa è durata troppo poco per una stima (servono almeno 4 minuti)." };
    const last = Math.max(...reached);
    const atLast = Math.min(RAMP_STEP_SECS, byTarget.get(last)!.secs);
    const map = Math.round(last - RAMP_STEP_W + (RAMP_STEP_W * atLast) / RAMP_STEP_SECS);
    const points: HrPowerPoint[] = [...byTarget]
      .filter(([, g]) => g.secs >= 45 && g.hr.length >= 20)
      .map(([w, g]) => ({ watts: w, hr: g.hr.slice(-30).reduce((a, b) => a + b, 0) / Math.min(30, g.hr.length) }));
    const deflection = hrDeflection(points);
    const r = rampFtp(map, RAMP_STEP_W, deflection, hrMax);
    return {
      ok: true,
      kind,
      ftp: r.watts,
      low: r.low,
      high: r.high,
      map,
      lines: [
        `MAP ${map} W: ultimo minuto completo ${last - RAMP_STEP_W} W, più ${atLast}" a ${last} W.`,
        `FTP = ${Math.round(r.fraction.low * 100)}–${Math.round(r.fraction.high * 100)}% del MAP (${r.fraction.why}).`,
        r.fromDeflection ? `Flesso della FC corretto per il ritardo: ${r.fromDeflection.low}–${r.fromDeflection.high} W.` : "Senza fascia cardio (o senza un flesso chiaro) conta solo il MAP.",
      ],
    };
  }
  if (kind === "20") {
    const best = bestAverage(power, 1200);
    if (!best || best.avg < 50) return { ok: false, kind, why: "Non trovo 20 minuti di potenza registrata." };
    const watts = Math.round(best.avg * 0.95);
    return {
      ok: true,
      kind,
      ftp: watts,
      low: round5(watts - 7),
      high: round5(watts + 7),
      lines: [`Media dei 20': ${Math.round(best.avg)} W. FTP = 95% della media.`, "Se hai dosato male (partenza troppo forte) il valore vero è un po' più alto."],
    };
  }
  const p3 = bestAverage(power, 180);
  const p12 = bestAverage(power, 720);
  if (!p3 || !p12 || p3.avg <= p12.avg) return { ok: false, kind, why: "Mancano i due sforzi da 3' e 12' (o il 3' non è più forte del 12')." };
  const cp = (p12.avg * 720 - p3.avg * 180) / (720 - 180);
  const wPrime = (p3.avg - cp) * 180;
  const watts = Math.round(cp);
  return {
    ok: true,
    kind,
    ftp: watts,
    low: round5(watts * 0.96),
    high: round5(watts * 1.03),
    cp: watts,
    wPrimeKj: Math.round(wPrime / 100) / 10,
    lines: [
      `3': ${Math.round(p3.avg)} W · 12': ${Math.round(p12.avg)} W.`,
      `Potenza critica ${watts} W (retta fra i due sforzi), W′ ${(Math.round(wPrime / 100) / 10).toString().replace(".", ",")} kJ.`,
      "La FTP di solito è uguale o poco sotto la potenza critica.",
    ],
  };
}

/** The outdoor FTP keeps the gap the athlete had between road and trainer (e.g. 260 / 250 → +10 W). */
export function newFtps(measuredIndoor: number, indoor: number | null, outdoor: number | null): { indoor: number; outdoor: number } {
  const gap = indoor && outdoor ? outdoor - indoor : 0;
  return { indoor: measuredIndoor, outdoor: measuredIndoor + gap };
}
