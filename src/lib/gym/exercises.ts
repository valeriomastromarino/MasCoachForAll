// Gym sessions for a cyclist (7 December 2026, layout A «Guidata» chosen by the athlete): the exercises with their cues and
// video, and the ready-made sessions the gym player runs one exercise at a time.
//
// Videos: real people, looped. The bundled ones are from the free set of Your Move (ymove.app, free for commercial use with
// the credit «Exercise video by Your Move»); the others the athlete films and adds from the phone (kept on the device).

export type GymExercise = {
  id: string;
  name: string;
  /** Three short cues, read at a glance between two sets. */
  cues: [string, string, string];
  /** File in /public/gym (bundled video), if there is one. */
  video?: string;
  /** «reps»: repetitions; «hold»: a position held for some seconds (plank). */
  mode: "reps" | "hold";
  /** Done on one leg or side at a time: the reps or seconds are per side. */
  perSide?: boolean;
  /** Loaded with kilos (bar, kettlebell, machine) or with the body only. */
  load: "kg" | "corpo";
  /** Kilos added or removed by − / +: 2.5 on a bar, 4 between kettlebells, 5 on a machine… */
  step: number;
};

export const EXERCISES: GymExercise[] = [
  {
    id: "squat-bilanciere",
    name: "Squat con bilanciere",
    cues: ["Petto alto, schiena neutra", "Ginocchia verso le punte", "Giù fino a cosce parallele"],
    video: "squat-bilanciere.mp4",
    mode: "reps",
    load: "kg",
    step: 2.5,
  },
  {
    id: "stacco-rumeno",
    name: "Stacco rumeno con kettlebell",
    cues: ["Ginocchia appena piegate", "Bacino indietro, schiena dritta", "Risali stringendo i glutei"],
    video: "stacco-rumeno-kettlebell.mp4",
    mode: "reps",
    load: "kg",
    step: 4,
  },
  {
    id: "leg-press",
    name: "Leg press",
    cues: ["Piedi larghi come le anche", "Bacino sempre appoggiato", "Spingi coi talloni, ginocchia non bloccate"],
    video: "leg-press.mp4",
    mode: "reps",
    load: "kg",
    step: 5,
  },
  {
    id: "goblet-squat",
    name: "Goblet squat",
    cues: ["Peso al petto, gomiti in basso", "Scendi fra le ginocchia", "Busto alto, talloni a terra"],
    video: "goblet-squat.mp4",
    mode: "reps",
    load: "kg",
    step: 2,
  },
  {
    id: "affondi-bulgari",
    name: "Affondi bulgari",
    cues: ["Piede dietro sulla panca", "Scendi in verticale", "Spingi col tallone davanti"],
    mode: "reps",
    perSide: true,
    load: "kg",
    step: 2,
  },
  {
    id: "step-up",
    name: "Step-up sulla panca",
    cues: ["Panca all'altezza del ginocchio", "Sali spingendo con la gamba sopra", "Scendi piano"],
    mode: "reps",
    perSide: true,
    load: "kg",
    step: 2,
  },
  {
    id: "ponte-glutei",
    name: "Ponte per i glutei",
    cues: ["Talloni vicini al sedere", "Sali e stringi i glutei 1″", "Non inarcare la schiena"],
    mode: "reps",
    load: "kg",
    step: 5,
  },
  {
    id: "polpacci",
    name: "Polpacci in piedi",
    cues: ["Avampiede sul bordo del gradino", "Sali sulle punte fino in alto", "Scendi lento sotto il gradino"],
    mode: "reps",
    load: "kg",
    step: 2,
  },
  {
    id: "plank",
    name: "Plank",
    cues: ["Gomiti sotto le spalle", "Corpo dritto dalla testa ai talloni", "Pancia e glutei stretti, respira"],
    mode: "hold",
    load: "corpo",
    step: 0,
  },
  {
    id: "plank-laterale",
    name: "Plank laterale",
    cues: ["Gomito sotto la spalla", "Bacino alto, corpo in linea", "Stesso tempo sull'altro lato"],
    mode: "hold",
    perSide: true,
    load: "corpo",
    step: 0,
  },
  {
    id: "dead-bug",
    name: "Dead bug",
    cues: ["Schiena bassa a terra", "Allunga braccio e gamba opposti", "Lento, senza staccare la schiena"],
    mode: "reps",
    perSide: true,
    load: "corpo",
    step: 0,
  },
  {
    id: "bird-dog",
    name: "Bird dog",
    cues: ["A quattro zampe, schiena piatta", "Allunga braccio e gamba opposti", "Fermati 2″ e torna lento"],
    mode: "reps",
    perSide: true,
    load: "corpo",
    step: 0,
  },
];

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));

export function exerciseById(id: string): GymExercise | undefined {
  return BY_ID.get(id);
}

/** One exercise of a session: how many sets, of how many reps (or seconds), with how much rest after each set. */
export type GymItem = {
  ex: string;
  sets: number;
  reps?: number;
  secs?: number;
  /** Kilos for the first time (afterwards the app proposes the ones used last time). */
  kg?: number;
  /** Seconds of rest after each set. */
  rest: number;
};

export type GymPlan = { id: string; name: string; sub: string; mins: number; items: GymItem[] };

/**
 * Strength for cycling: heavy and few reps on the legs (it is what improves economy and the final sprint without adding
 * bulk), one leg at a time to even out the sides, and some core to hold the position on the bike.
 */
export const PLANS: GymPlan[] = [
  {
    id: "gambe-forza",
    name: "Gambe · forza",
    sub: "Carichi alti e poche ripetizioni: la forza che serve in salita e negli scatti",
    mins: 45,
    items: [
      { ex: "squat-bilanciere", sets: 4, reps: 6, kg: 40, rest: 150 },
      { ex: "stacco-rumeno", sets: 3, reps: 8, kg: 16, rest: 120 },
      { ex: "leg-press", sets: 3, reps: 8, kg: 80, rest: 120 },
      { ex: "affondi-bulgari", sets: 3, reps: 8, kg: 16, rest: 90 },
      { ex: "polpacci", sets: 3, reps: 12, kg: 0, rest: 60 },
      { ex: "plank", sets: 3, secs: 40, rest: 45 },
    ],
  },
  {
    id: "gambe-kettlebell",
    name: "Gambe · kettlebell",
    sub: "Più leggera, anche a casa: un kettlebell e una panca",
    mins: 35,
    items: [
      { ex: "goblet-squat", sets: 3, reps: 10, kg: 16, rest: 90 },
      { ex: "stacco-rumeno", sets: 3, reps: 10, kg: 16, rest: 90 },
      { ex: "step-up", sets: 3, reps: 10, kg: 0, rest: 60 },
      { ex: "ponte-glutei", sets: 3, reps: 12, kg: 0, rest: 60 },
      { ex: "plank-laterale", sets: 2, secs: 30, rest: 30 },
      { ex: "dead-bug", sets: 3, reps: 10, rest: 45 },
    ],
  },
  {
    id: "core",
    name: "Core per ciclisti",
    sub: "Un quarto d'ora per la schiena e la posizione in bici",
    mins: 15,
    items: [
      { ex: "plank", sets: 3, secs: 40, rest: 30 },
      { ex: "plank-laterale", sets: 2, secs: 30, rest: 30 },
      { ex: "dead-bug", sets: 2, reps: 10, rest: 30 },
      { ex: "bird-dog", sets: 2, reps: 10, rest: 30 },
      { ex: "ponte-glutei", sets: 2, reps: 15, kg: 0, rest: 30 },
    ],
  },
];

export function planById(id: string): GymPlan | undefined {
  return PLANS.find((p) => p.id === id);
}
