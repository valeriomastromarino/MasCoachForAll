// What the one-page player of the Rulli app says about the ride (20 December 2026, design «versione unita»):
// the role of each step («Ripetuta 3 di 4», «Recupero»…), the zone of the power being ridden, and where that power sits
// against the ERG target. Pure, tested in rideScreen.test.ts.
import { zoneOfFraction } from "../workout";
import type { PlayerStep, PlayerWorkout } from "./timeline";

/** A step is work from the tempo band up (76% of FTP). */
const WORK = 0.76;

const mean = (s: PlayerStep) => (s.from + s.to) / 2;

/**
 * The name of every step as the screen says it. With work steps: warm-up before the first, cool-down after the last,
 * «Ripetuta k di n» for the work and «Recupero» between. Without (an endurance ride): «Tratto i di n». The all-out parts
 * and the ramp of a guided test keep the coach's line written in the step.
 */
export function stepRoles(w: Pick<PlayerWorkout, "steps" | "ftp">): string[] {
  const work = w.steps.map((s) => mean(s) >= WORK * w.ftp);
  const first = work.indexOf(true);
  const last = work.lastIndexOf(true);
  const total = work.filter(Boolean).length;
  let k = 0;
  return w.steps.map((s, i) => {
    if ((s.free || s.rampTest) && s.label) return s.label;
    if (first < 0) return `Tratto ${i + 1} di ${w.steps.length}`;
    if (work[i]) return `Ripetuta ${++k} di ${total}`;
    if (i < first) return "Riscaldamento";
    if (i > last) return "Defaticamento";
    return "Recupero";
  });
}

export const ZONE_NAME = ["", "Recupero", "Fondo", "Tempo", "Soglia", "VO2max", "Anaerobico", "Sprint"];

/** Coggan zone (1-7) of a power at this FTP. */
export const powerZone = (watts: number, ftp: number): number => zoneOfFraction(watts / Math.max(1, ftp));

/** «8' al 108%», «30" al 150%», «10' da 50 a 75%»: the step's length and its target as a share of FTP. */
export function stepShare(s: PlayerStep, ftp: number, k = 1): string {
  const pct = (x: number) => Math.round(((x * k) / Math.max(1, ftp)) * 100);
  const len = s.secs < 60 ? `${s.secs}"` : s.secs % 60 === 0 ? `${s.secs / 60}'` : `${Math.floor(s.secs / 60)}'${String(s.secs % 60).padStart(2, "0")}"`;
  return s.ramp ? `${len} da ${pct(s.from)} a ${pct(s.to)}%` : `${len} al ${pct(s.from)}%`;
}

export type Band = {
  /** Where the power sits on the bar, 0-1 (the bar spans the target ± 20%). */
  at: number;
  /** The window that counts as on target, 0-1. */
  lo: number;
  hi: number;
  state: "sotto" | "nella fascia" | "sopra";
};

/** The ERG window: the target ± 3% (at least 5 W). */
export function band(power: number, target: number): Band {
  const span = Math.max(20, target * 0.2);
  const win = Math.max(5, target * 0.03);
  const pos = (w: number) => Math.min(1, Math.max(0, (w - (target - span)) / (2 * span)));
  return {
    at: pos(power),
    lo: pos(target - win),
    hi: pos(target + win),
    state: power < target - win ? "sotto" : power > target + win ? "sopra" : "nella fascia",
  };
}
