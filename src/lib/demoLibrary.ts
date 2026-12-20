// Demo library of the Rulli app (`/api/library?tutte=1` without an Intervals.icu key): a few sessions per training zone,
// written like Intervals.icu workouts (steps in % of FTP), so browsing, the categories and the player all work in demo.
import type { IcuFolder, IcuLibraryWorkout } from "./intervals/types";
import type { RawStep } from "./workout";

const pct = (value: number) => ({ value, units: "%ftp" });
const step = (min: number, p: number, text?: string, rpm?: number): RawStep => ({
  duration: Math.round(min * 60),
  power: pct(p),
  ...(text ? { text } : {}),
  ...(rpm ? { cadence: { value: rpm, units: "rpm" } } : {}),
});
const ramp = (min: number, from: number, to: number, text: string): RawStep => ({
  duration: min * 60,
  ramp: true,
  power: { start: from, end: to, units: "%ftp" },
  text,
});
const reps = (n: number, text: string, ...steps: RawStep[]): RawStep => ({ reps: n, text, steps });
const warm = ramp(10, 50, 75, "Riscaldamento");
const cool = step(8, 50, "Defaticamento");

type Demo = { name: string; folder: number; description: string; steps: RawStep[] };

const DEMO: Demo[] = [
  { name: "Recupero agile 45'", folder: 12, description: "Pedalata sciolta, cadenza alta, nessuno sforzo.", steps: [step(10, 50, "Sciolto"), reps(4, "Agile", step(1, 55, undefined, 105), step(4, 52)), step(15, 50, "Sciolto")] },
  { name: "Endurance Z2 1h", folder: 12, description: "Fondo in Z2 costante.", steps: [warm, step(45, 68, "Z2"), step(5, 50, "Defaticamento")] },
  { name: "Endurance Z2 1h30", folder: 12, description: "Fondo lungo in Z2.", steps: [warm, step(72, 68, "Z2"), cool] },
  { name: "Z2 agile 4x8'", folder: 11, description: "Fondo con tratti a 100 rpm.", steps: [warm, step(10, 66), reps(4, "Agile 4x", step(8, 70, undefined, 100), step(4, 62)), step(9, 66), cool] },
  { name: "Tempo 3x15'", folder: 11, description: "Tre blocchi a ritmo medio.", steps: [warm, reps(3, "Tempo 3x", step(15, 82), step(5, 55)), step(2, 60), cool] },
  { name: "Tempo 2x30'", folder: 11, description: "Due blocchi lunghi a ritmo medio.", steps: [warm, reps(2, "Tempo 2x", step(30, 80), step(6, 55)), cool] },
  { name: "Sweet spot 3x12'", folder: 11, description: "Sotto la soglia, il lavoro più redditizio per la FTP.", steps: [warm, step(3, 88, "Apertura"), step(4, 55), reps(3, "Sweet spot 3x", step(12, 90), step(4, 55)), cool] },
  { name: "Sweet spot 2x20'", folder: 11, description: "Due blocchi lunghi sotto la soglia.", steps: [warm, reps(2, "Sweet spot 2x", step(20, 90), step(5, 55)), step(5, 60), cool] },
  { name: "Soglia 4x10'", folder: 10, description: "Alla soglia con recuperi brevi.", steps: [warm, step(3, 88, "Apertura"), step(4, 55), reps(4, "Soglia 4x", step(10, 100), step(4, 55)), cool] },
  { name: "Soglia 3x12'", folder: 10, description: "Tre ripetute alla soglia.", steps: [warm, step(3, 88, "Apertura"), step(4, 55), reps(3, "Soglia 3x", step(12, 98), step(5, 55)), cool] },
  { name: "Over-under 3x8'", folder: 10, description: "Sopra e sotto la soglia: 2' al 95% e 1' al 105%.", steps: [warm, step(5, 60), reps(3, "Over-under 3x", reps(2, "Blocco", step(2, 95), step(1, 105)), step(2, 95), step(5, 55)), cool] },
  { name: "VO2max 5x4'", folder: 10, description: "Ripetute da 4' al 115%.", steps: [warm, step(3, 88, "Apertura"), step(4, 55), reps(5, "VO2max 5x", step(4, 115), step(4, 50)), cool] },
  { name: "VO2max 4x4'", folder: 10, description: "Ripetute da 4' al 120%.", steps: [warm, step(3, 88, "Apertura"), step(4, 55), reps(4, "VO2max 4x", step(4, 120), step(4, 50)), step(5, 60), cool] },
  { name: "30/15 2x13'", folder: 11, description: "30\" forti e 15\" facili, due serie da 13'.", steps: [warm, step(5, 60), reps(2, "30/15", reps(17, "30/15", step(0.5, 120), step(0.25, 50)), step(6, 50)), cool] },
  { name: "Anaerobico 8x1'", folder: 10, description: "Un minuto a tutta, recupero lungo.", steps: [warm, step(5, 65), reps(8, "Anaerobico 8x", step(1, 140), step(3, 50)), step(4, 60), cool] },
  { name: "Sprint 8x15\" in Z2", folder: 12, description: "Fondo con sprint da 15\" ogni 5'.", steps: [warm, step(8, 68), reps(8, "Sprint 8x", step(0.25, 200), step(4.75, 66)), cool] },
];

function flat(steps: RawStep[]): { secs: number; p: number }[] {
  return steps.flatMap((s) => {
    if (s.steps?.length) {
      const inner = flat(s.steps);
      return Array.from({ length: s.reps ?? 1 }, () => inner).flat();
    }
    const p = s.power?.value ?? ((s.power?.start ?? 50) + (s.power?.end ?? 50)) / 2;
    return [{ secs: s.duration ?? 0, p: p / 100 }];
  });
}

export const DEMO_FOLDERS: IcuFolder[] = [
  { id: 10, name: "Piani demo", type: "FOLDER" },
  { id: 11, name: "MasCoach Coach", type: "FOLDER" },
  { id: 12, name: "Workouts", type: "FOLDER" },
];

export const DEMO_WORKOUTS: IcuLibraryWorkout[] = DEMO.map((d, i) => {
  const parts = flat(d.steps);
  const secs = parts.reduce((t, x) => t + x.secs, 0);
  // TSS = hours × IF² × 100, step by step.
  const tss = parts.reduce((t, x) => t + (x.secs / 3600) * x.p * x.p * 100, 0);
  return {
    id: 9000 + i,
    name: d.name,
    type: "VirtualRide",
    folder_id: d.folder,
    moving_time: secs,
    icu_training_load: Math.round(tss),
    description: d.description,
    indoor: true,
    workout_doc: { steps: d.steps },
  };
});
