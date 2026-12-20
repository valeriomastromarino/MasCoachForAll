// Turns an Intervals.icu planned workout into what the player runs; plus a built-in workout to try the trainer
// without Intervals.icu (demo data, or just testing the connection).
import type { IcuAthlete, IcuEvent, IcuLibraryWorkout } from "../intervals/types";
import { capitalize } from "../text";
import type { RawStep } from "../workout";
import { buildTimeline, type PlayerWorkout, totalSecs } from "./timeline";

export const DEMO_WORKOUT_ID = "prova";

/** Player id of a library workout (the Rulli app plays the library too): "lib-123". Never paired with a calendar event. */
export const LIBRARY_PREFIX = "lib-";
export const libraryPlayerId = (id: number | string) => `${LIBRARY_PREFIX}${id}`;
export const libraryIdOf = (id: string): number | null => (id.startsWith(LIBRARY_PREFIX) && /^\d+$/.test(id.slice(LIBRARY_PREFIX.length)) ? Number(id.slice(LIBRARY_PREFIX.length)) : null);

/** Outdoor FTP of the athlete (the Ride settings). */
export function outdoorFtp(athlete: IcuAthlete | null): number | null {
  const s = athlete?.sportSettings?.find((x) => x.types?.includes("Ride")) ?? athlete?.sportSettings?.[0];
  return s?.ftp || null;
}

/** Indoor FTP of the athlete (falls back to the outdoor one). */
export function indoorFtp(athlete: IcuAthlete | null): number | null {
  const s = athlete?.sportSettings?.find((x) => x.types?.includes("VirtualRide")) ?? athlete?.sportSettings?.find((x) => x.types?.includes("Ride"));
  return s?.indoor_ftp || s?.ftp || null;
}

/** `athleteFtp` is the indoor FTP: it wins over the FTP Intervals.icu resolved the event with (the outdoor one, unless the event is marked indoor). */
export function playerWorkout(e: IcuEvent, athleteFtp: number | null): PlayerWorkout {
  const ftp = athleteFtp || e.workout_doc?.ftp || 200;
  const steps = buildTimeline(e.workout_doc?.steps, ftp);
  return {
    id: String(e.id),
    name: capitalize(e.name ?? "Allenamento"),
    date: e.start_date_local.slice(0, 10),
    ftp,
    description: e.description?.trim() || null,
    steps,
    totalSecs: totalSecs(steps),
  };
}

/** A library workout ridden today (the Rulli app): same as a planned one, with the athlete's indoor FTP. */
export function libraryWorkout(w: IcuLibraryWorkout, athleteFtp: number | null, today: string): PlayerWorkout {
  const ftp = athleteFtp || 200;
  const steps = buildTimeline(w.workout_doc?.steps, ftp);
  return {
    id: libraryPlayerId(w.id),
    name: capitalize(w.name ?? "Allenamento"),
    date: today,
    ftp,
    description: w.description?.trim() || null,
    steps,
    totalSecs: totalSecs(steps),
  };
}

const DEMO_STEPS: RawStep[] = [
  { text: "Riscaldamento", duration: 300, ramp: true, power: { start: 45, end: 65, units: "%ftp" } },
  { text: "Prova ERG 3x", reps: 3, steps: [
    { duration: 60, power: { value: 90, units: "%ftp" }, cadence: { start: 85, end: 95, units: "rpm" } },
    { duration: 60, power: { value: 55, units: "%ftp" } },
  ] },
  { text: "Defaticamento", duration: 180, power: { value: 50, units: "%ftp" } },
];

/** A 14-minute workout to try ERG, resistance and sensors. */
export function demoWorkout(ftp: number | null, today: string): PlayerWorkout {
  const f = ftp || 200;
  const steps = buildTimeline(DEMO_STEPS, f);
  return {
    id: DEMO_WORKOUT_ID,
    name: "Prova del rullo",
    date: today,
    ftp: f,
    description: "Allenamento di prova: riscaldamento, 3 cambi di potenza da 1′ e defaticamento. Serve a provare ERG, resistenza e sensori.",
    steps,
    totalSecs: totalSecs(steps),
  };
}
