// Other versions of the same session (28 November 2026, version A of docs/anteprime-varianti-seduta-2026-11-28.html):
// a VO2max 5×4' can become 4×4', 6×3', 30/30, 40/20 or 30/15, a threshold 2×20' a 3×15' or an over-under, with the same
// type and about the same time. A version already in the athlete's library is taken from there; the others are built
// here, with the same warm-up and cool-down, and filled with Z2 up to the session's minutes. Each one is classified like
// a library workout and kept only if it is still the same type, so the week's count of quality sessions does not change.
import type { LibraryWorkout } from "@/lib/calendar";
import { BAND, blocksOf, estimateTss, type Section, type Step, type Target, totalSecs } from "./build/model";
import { type Classified, CLASS_LABEL, classifyWorkout, type WorkoutClass } from "./classify";

export type Variant = {
  key: string;
  /** "30/30", "4×4'": the format, as the athlete says it. */
  label: string;
  /** Why one would pick it, in a few words. */
  why: string;
  /** The main set with the watts ("3 × (10 × 30" a 325 W / 30" a 125 W)"). */
  work: string;
  name: string;
  sections: Section[];
  mins: number;
  tss: number;
  blocks: LibraryWorkout["blocks"];
  /** The same format found in the library: used as it is. */
  lib?: Classified;
};

type Format = {
  key: string;
  label: string;
  why: string;
  /** How the library and the session's own name write it. */
  match: RegExp;
  /** The main set (between warm-up and cool-down) and how to say it with the watts. */
  main: () => Section[];
  say: (w: (f: number) => number) => string;
  /** The whole session, for the rides where the format is the ride itself (Z2, recovery). */
  whole?: (secs: number) => Section[] | null;
};

const EASY: Target = { lo: 0.55, hi: 0.55 };
const LOW: Target = { lo: 0.5, hi: 0.5 };
const t = (lo: number, hi = lo): Target => ({ lo, hi });
const step = (secs: number, target: Target, extra: Partial<Step> = {}): Step => ({ secs, target, ...extra });
const rep = (title: string, reps: number, steps: Step[]): Section => ({ title, reps, steps });
/** Whole minutes, as a person writes a ride ("14'", not "14'36""). */
const wholeMin = (secs: number) => Math.floor(secs / 60) * 60;
/** Repeats in sets, with an easy rest between the sets. */
const sets = (title: string, n: number, reps: number, steps: Step[], restSecs: number): Section[] => {
  const out: Section[] = [];
  for (let i = 0; i < n; i++) {
    out.push(rep(`${title} serie ${i + 1}`, reps, steps));
    if (i < n - 1) out.push(rep("Recupero", 1, [step(restSecs, EASY)]));
  }
  return out;
};
/** Equal efforts with an easy recovery after each (the last one included: it leads into the cool-down). */
const intervals = (title: string, n: number, workSecs: number, target: Target, restSecs: number): Section[] => [rep(title, n, [step(workSecs, target), step(restSecs, EASY)])];

const FORMATS: Partial<Record<WorkoutClass, Format[]>> = {
  vo2: [
    { key: "5x4", label: "5×4'", why: "il classico: 20' sopra il VO2max", match: /\b5\s*[x×]\s*4\b/i, main: () => intervals("VO2max", 5, 240, t(1.15, 1.2), 240), say: (w) => `5 × 4' a ${w(1.175)} W · rec 4'` },
    { key: "4x4", label: "4×4' più intensi", why: "una ripetuta in meno, un po' più forte", match: /\b4\s*[x×]\s*4\b/i, main: () => intervals("VO2max", 4, 240, t(1.18, 1.22), 240), say: (w) => `4 × 4' a ${w(1.2)} W · rec 4'` },
    { key: "6x3", label: "6×3'", why: "ripetute più corte, più facile tenerle", match: /\b6\s*[x×]\s*3\b/i, main: () => intervals("VO2max", 6, 180, t(1.15, 1.2), 180), say: (w) => `6 × 3' a ${w(1.175)} W · rec 3'` },
    { key: "4x5", label: "4×5'", why: "ripetute lunghe, appena sopra la soglia del VO2", match: /\b4\s*[x×]\s*5\b/i, main: () => intervals("VO2max", 4, 300, t(1.1, 1.15), 240), say: (w) => `4 × 5' a ${w(1.125)} W · rec 4'` },
    { key: "30-30", label: "30/30", why: "tanto tempo vicino al VO2max, meno fatica", match: /\b30\s*["”]?\s*\/\s*30\b/, main: () => sets("30/30", 3, 10, [step(30, t(1.25, 1.3)), step(30, LOW)], 240), say: (w) => `3 × (10 × 30" a ${w(1.275)} W / 30" a ${w(0.5)} W)` },
    { key: "40-20", label: "40/20", why: "come il 30/30, recuperi più corti", match: /\b40\s*["”]?\s*\/\s*20\b/, main: () => sets("40/20", 3, 8, [step(40, t(1.25, 1.3)), step(20, LOW)], 240), say: (w) => `3 × (8 × 40" a ${w(1.275)} W / 20" a ${w(0.5)} W)` },
    { key: "30-15", label: "30/15 (Rønnestad)", why: "il formato degli studi di Rønnestad", match: /\b30\s*["”]?\s*\/\s*15\b|r[øo]nnestad/i, main: () => sets("30/15", 3, 13, [step(30, t(1.2, 1.25)), step(15, LOW)], 180), say: (w) => `3 × (13 × 30" a ${w(1.225)} W / 15" a ${w(0.5)} W)` },
  ],
  soglia: [
    { key: "2x20", label: "2×20'", why: "il classico: 40' a soglia", match: /\b2\s*[x×]\s*20\b/i, main: () => intervals("Soglia", 2, 1200, t(0.95, 1.0), 300), say: (w) => `2 × 20' a ${w(0.975)} W · rec 5'` },
    { key: "3x15", label: "3×15'", why: "più lavoro in blocchi più corti", match: /\b3\s*[x×]\s*15\b/i, main: () => intervals("Soglia", 3, 900, t(0.95, 1.0), 300), say: (w) => `3 × 15' a ${w(0.975)} W · rec 5'` },
    { key: "3x12", label: "3×12'", why: "blocchi corti, appena più forti", match: /\b3\s*[x×]\s*12\b/i, main: () => intervals("Soglia", 3, 720, t(0.97, 1.02), 240), say: (w) => `3 × 12' a ${w(0.995)} W · rec 4'` },
    { key: "4x10", label: "4×10'", why: "facile da tenere, stesso lavoro", match: /\b4\s*[x×]\s*10\b/i, main: () => intervals("Soglia", 4, 600, t(0.97, 1.02), 240), say: (w) => `4 × 10' a ${w(0.995)} W · rec 4'` },
    { key: "over-under", label: "Over-under", why: "2' sopra e 2' sotto: abitua ai cambi di ritmo", match: /over.?under/i, main: () => sets("Over-under", 3, 3, [step(120, t(1.05)), step(120, t(0.9))], 300), say: (w) => `3 × 12' (2' a ${w(1.05)} W / 2' a ${w(0.9)} W) · rec 5'` },
  ],
  sweetspot: [
    { key: "3x12", label: "3×12'", why: "il più comune", match: /\b3\s*[x×]\s*12\b/i, main: () => intervals("Sweet spot", 3, 720, t(0.88, 0.93), 240), say: (w) => `3 × 12' a ${w(0.905)} W · rec 4'` },
    { key: "3x15", label: "3×15'", why: "un po' più di lavoro", match: /\b3\s*[x×]\s*15\b/i, main: () => intervals("Sweet spot", 3, 900, t(0.88, 0.93), 300), say: (w) => `3 × 15' a ${w(0.905)} W · rec 5'` },
    { key: "2x20", label: "2×20'", why: "blocchi lunghi, testa e resistenza", match: /\b2\s*[x×]\s*20\b/i, main: () => intervals("Sweet spot", 2, 1200, t(0.88, 0.93), 300), say: (w) => `2 × 20' a ${w(0.905)} W · rec 5'` },
    { key: "4x10", label: "4×10'", why: "facile da tenere sui rulli", match: /\b4\s*[x×]\s*10\b/i, main: () => intervals("Sweet spot", 4, 600, t(0.88, 0.93), 180), say: (w) => `4 × 10' a ${w(0.905)} W · rec 3'` },
    { key: "1x40", label: "40' continui", why: "come in salita lunga, senza pause", match: /\b(1\s*[x×]\s*)?40'?\s*(continu|di fila)/i, main: () => [rep("Sweet spot", 1, [step(2400, t(0.86, 0.9))])], say: (w) => `40' di fila a ${w(0.88)} W` },
  ],
  tempo: [
    { key: "3x20", label: "3×20'", why: "il classico del ritmo", match: /\b3\s*[x×]\s*20\b/i, main: () => intervals("Tempo", 3, 1200, t(0.8, 0.86), 300), say: (w) => `3 × 20' a ${w(0.83)} W · rec 5'` },
    { key: "2x30", label: "2×30'", why: "blocchi lunghi, più resistenza", match: /\b2\s*[x×]\s*30\b/i, main: () => intervals("Tempo", 2, 1800, t(0.8, 0.86), 300), say: (w) => `2 × 30' a ${w(0.83)} W · rec 5'` },
    { key: "4x15", label: "4×15'", why: "più facile da spezzare", match: /\b4\s*[x×]\s*15\b/i, main: () => intervals("Tempo", 4, 900, t(0.8, 0.86), 240), say: (w) => `4 × 15' a ${w(0.83)} W · rec 4'` },
    { key: "60", label: "60' continui", why: "ritmo da granfondo, senza pause", match: /\b60'?\s*(continu|di fila)/i, main: () => [rep("Tempo", 1, [step(3600, t(0.78, 0.83))])], say: (w) => `60' di fila a ${w(0.805)} W` },
  ],
  anaerobico: [
    { key: "8x1", label: "8×1'", why: "il classico dell'anaerobico", match: /\b8\s*[x×]\s*1'?(?!\d)/i, main: () => intervals("Anaerobico", 8, 60, t(1.3, 1.4), 120), say: (w) => `8 × 1' a ${w(1.35)} W · rec 2'` },
    { key: "6x90", label: "6×1'30\"", why: "sforzi un po' più lunghi", match: /\b6\s*[x×]\s*(90|1'30)/i, main: () => intervals("Anaerobico", 6, 90, t(1.25, 1.3), 180), say: (w) => `6 × 1'30" a ${w(1.275)} W · rec 3'` },
    { key: "10x45", label: "10×45\"", why: "corti e molto forti", match: /\b10\s*[x×]\s*45/i, main: () => intervals("Anaerobico", 10, 45, t(1.4, 1.5), 105), say: (w) => `10 × 45" a ${w(1.45)} W · rec 1'45"` },
    { key: "2x6x30", label: "2×(6×30\")", why: "a tutta, recuperi corti", match: /\b6\s*[x×]\s*30\b/i, main: () => sets("30\" a tutta", 2, 6, [step(30, t(1.5)), step(30, LOW)], 300), say: (w) => `2 × (6 × 30" a ${w(1.5)} W / 30" piano)` },
  ],
};

/** Rides where the format is the whole ride, built to the session's minutes. */
const WHOLE: Partial<Record<WorkoutClass, Format[]>> = {
  z2: [
    { key: "solo", label: "Solo Z2", why: "fondo regolare, niente cambi", match: /^(z2|fondo|lunga)\b(?!.*(tempo|sprint|ritmo|finale|agil))/i, main: () => [], say: (w) => `tutto a ${w(0.685)} W`, whole: (secs) => (secs < 1800 ? null : [warm(600), rep("Z2", 1, [step(secs - 900, BAND.z2)]), cool(300)]) },
    // Sprints in a Z2 ride make it a sprint session, and 15' or more of tempo a tempo one (in a ride under 2 h 30):
    // the versions below stay Z2 for the engine.
    { key: "agile", label: "Z2 agile", why: "4 tratti a cadenza alta: pedalata più rotonda", match: /agil|cadenz/i, main: () => [], say: (w) => `Z2 a ${w(0.685)} W con 4 × 8' a 100 rpm`, whole: (secs) => {
      if (secs < 3600) return null;
      const gap = wholeMin((secs - 900 - 4 * 480) / 5);
      return [warm(600), rep("Z2", 1, [step(gap, BAND.z2)]), rep("Agile", 4, [step(480, BAND.z2, { rpm: 100 }), step(gap, BAND.z2)]), cool(300)];
    } },
    { key: "ritmo", label: "Z2 con 2 tratti a ritmo", why: "2 × 6' a tempo: un po' di brio senza fatica", match: /ritmo|tempo/i, main: () => [], say: (w) => `Z2 a ${w(0.685)} W con 2 × 6' a ${w(0.83)} W`, whole: (secs) => {
      if (secs < 3600) return null;
      const gap = wholeMin((secs - 900 - 2 * 360) / 3);
      return [warm(600), rep("Z2", 1, [step(gap, BAND.z2)]), rep("A ritmo", 2, [step(360, BAND.tempo), step(gap, BAND.z2)]), cool(300)];
    } },
    { key: "finale", label: "Lunga con finale a ritmo", why: "gli ultimi 20' a tempo, a gambe stanche", match: /finale/i, main: () => [], say: (w) => `Z2 a ${w(0.685)} W, poi 20' a ${w(0.83)} W`, whole: (secs) => (secs < 9000 ? null : [warm(600), rep("Z2", 1, [step(secs - 900 - 1200, BAND.z2)]), rep("Finale a ritmo", 1, [step(1200, BAND.tempo)]), cool(300)]) },
  ],
  recupero: [
    { key: "z1", label: "Z1 continuo", why: "solo girare le gambe", match: /^(recupero|z1)\b(?!.*agil)/i, main: () => [], say: (w) => `tutto sotto i ${w(0.55)} W`, whole: (secs) => (secs < 1200 ? null : [rep("Recupero", 1, [step(secs, t(0.45, 0.55))])]) },
    { key: "agili", label: "Z1 con 4×1' agili", why: "cadenza alta, nessuna fatica", match: /agil/i, main: () => [], say: (w) => `Z1 a ${w(0.5)} W con 4 × 1' a 105 rpm`, whole: (secs) => {
      if (secs < 1500) return null;
      const gap = wholeMin((secs - 240) / 5);
      return [rep("Recupero", 1, [step(gap, t(0.45, 0.55))]), rep("Agili", 4, [step(60, t(0.55), { rpm: 105 }), step(gap, t(0.45, 0.55))])];
    } },
  ],
};

const warm = (secs: number): Section => rep("Riscaldamento", 1, [step(secs, t(0.5, 0.75), { ramp: true })]);
const cool = (secs: number): Section => rep("Defaticamento", 1, [step(secs, LOW)]);

/** A built workout read as the library ones are (same classifier), to check its type. */
function asLibrary(name: string, sections: Section[], indoor: boolean): LibraryWorkout {
  return { id: -1, name, type: indoor ? "VirtualRide" : "Ride", secs: totalSecs(sections), tss: estimateTss(sections), description: null, blocks: blocksOf(sections), indoor };
}

/** The main set inside warm-up and cool-down, with Z2 after the warm-up up to the session's time. */
function around(main: Section[], secs: number): Section[] | null {
  const base = 600 + totalSecs(main) + 480;
  // Much longer than the session: it would change the week's load.
  if (base > secs * 1.15 + 120) return null;
  const extra = secs - base;
  const out: Section[] = [warm(600)];
  if (extra >= 180) out.push(rep("Z2", 1, [step(Math.round(extra / 60) * 60, BAND.z2)]));
  out.push(...main, cool(extra > 0 && extra < 180 ? 480 + extra : 480));
  return out;
}

export type VariantInput = {
  /** The session now on the day. */
  current: { cls: WorkoutClass; name: string; mins: number; id?: number | null };
  indoor: boolean;
  /** The FTP the session is ridden on (the trainer one indoors), for the watts in the text. */
  ftp: number | null;
  /** The athlete's library, already classified and filtered as the day sheet does. */
  pool: Classified[];
  /**
   * Only sessions of the library, never built ones (19 December 2026: with the Road Cycling Academy folder the engine
   * takes every session from there). The other library sessions of the same type and about the same time are offered too.
   */
  libraryOnly?: boolean;
};

/** Library sessions of the same type offered besides the named formats, when only the library may be used. */
const MAX_LIBRARY_ONLY = 6;

/** The other versions of the session, the library ones first; never the format it already is. */
export function variantsFor(input: VariantInput): Variant[] {
  const { current, indoor } = input;
  // A version stays where the session is ridden: outdoors none made only for the trainer, on the trainer none made for the road.
  const pool = input.pool.filter((c) => (indoor ? c.where !== "outdoor" : !c.indoor));
  if (input.libraryOnly) return libraryVersions({ ...input, pool });
  const formats = FORMATS[current.cls] ?? WHOLE[current.cls] ?? [];
  const secs = Math.round(current.mins * 60);
  const f = input.ftp ?? 250;
  const w = (x: number) => Math.round((x * f) / 5) * 5;
  const sameType = pool.filter((c) => c.cls === current.cls && c.w.id !== current.id);
  const out: Variant[] = [];
  for (const fm of formats) {
    if (fm.match.test(current.name)) continue;
    // The library first: the same format, about the same time.
    const lib = sameType.filter((c) => fm.match.test(c.w.name) && Math.abs(c.mins - current.mins) <= Math.max(10, current.mins * 0.15)).sort((a, b) => Math.abs(a.mins - current.mins) - Math.abs(b.mins - current.mins))[0];
    if (lib) {
      // Its own name: the library's sets and watts may differ from the ones written here.
      out.push({ key: fm.key, label: fm.label, why: fm.why, work: `«${lib.w.name}»`, name: lib.w.name, sections: [], mins: Math.round(lib.mins), tss: Math.round(lib.tss), blocks: lib.w.blocks, lib });
      continue;
    }
    const sections = fm.whole ? fm.whole(secs) : around(fm.main(), secs);
    if (!sections) continue;
    // Whole-minute blocks leave a few minutes short of the ride: they go to the last block ridden once (the cool-down).
    const short = fm.whole ? secs - totalSecs(sections) : 0;
    const once = [...sections].reverse().find((s) => s.reps === 1);
    if (short > 0 && once) once.steps[once.steps.length - 1].secs += short;
    const mins = Math.round(totalSecs(sections) / 60);
    // "VO2max 4×4' 55' Indoor"; a whole-ride format already says what it is ("Z2 agile 120'").
    const title = fm.label.replace(/ \(.*\)$/, "").replace(/ più intensi$/, "");
    const name = `${fm.whole ? title : `${CLASS_LABEL[current.cls]} ${title}`} ${mins}'${indoor ? " Indoor" : ""}`;
    const as = asLibrary(name, sections, indoor);
    // Kept only if it is still the same type: the week's count of quality sessions must not change.
    if (classifyWorkout(as).cls !== current.cls) continue;
    out.push({ key: fm.key, label: fm.label, why: fm.why, work: fm.say(w), name, sections, mins, tss: as.tss ?? estimateTss(sections), blocks: as.blocks });
  }
  return out;
}

/**
 * Library-only versions: first the named formats the library has (so «il 30/30 invece del 5x4» still works in the chat),
 * then the other library sessions of the same type within ±20% of the time, closest first. Nothing is built.
 */
function libraryVersions(input: VariantInput): Variant[] {
  const { current, pool } = input;
  const near = (c: Classified) => Math.abs(c.mins - current.mins) <= Math.max(10, current.mins * 0.2);
  const byCloseness = (a: Classified, b: Classified) => Math.abs(a.mins - current.mins) - Math.abs(b.mins - current.mins);
  const sameType = pool.filter((c) => c.cls === current.cls && c.w.id !== current.id && c.w.name !== current.name && near(c)).sort(byCloseness);
  const out: Variant[] = [];
  const used = new Set<number>();
  const asVariant = (key: string, label: string, why: string, c: Classified): Variant => {
    used.add(c.w.id);
    return { key, label, why, work: `«${c.w.name}»`, name: c.w.name, sections: [], mins: Math.round(c.mins), tss: Math.round(c.tss), blocks: c.w.blocks, lib: c };
  };
  for (const fm of FORMATS[current.cls] ?? WHOLE[current.cls] ?? []) {
    if (fm.match.test(current.name)) continue;
    const lib = sameType.find((c) => fm.match.test(c.w.name) && !used.has(c.w.id));
    if (lib) out.push(asVariant(fm.key, fm.label, fm.why, lib));
  }
  for (const c of sameType) {
    if (out.length >= MAX_LIBRARY_ONLY) break;
    if (used.has(c.w.id)) continue;
    // "Tempo con scatti · 1h12'": the name without the time, which the line below already shows.
    const label = c.w.name.split(" · ").filter((part, i) => i === 0 || !/^(\d+h)?(\d+')?$/.test(part.replace(/\s*\([A-Z]\)$/, ""))).join(" · ");
    out.push(asVariant(`lib-${c.w.id}`, label, "stesso tipo, dalla tua libreria", c));
  }
  return out;
}
