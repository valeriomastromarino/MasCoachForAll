import { describe as group, expect, it } from "vitest";
import { EXERCISES, PLANS, planById, type GymPlan } from "./exercises";
import {
  adjust,
  changeRest,
  describe,
  doneLines,
  finish,
  goTo,
  kgText,
  lastLoads,
  nextExercise,
  nextPending,
  primary,
  resumable,
  skipRest,
  startSession,
  summary,
  tick,
} from "./session";

const T0 = 1_000_000;
const plan: GymPlan = {
  id: "prova",
  name: "Prova",
  sub: "",
  mins: 10,
  items: [
    { ex: "squat-bilanciere", sets: 2, reps: 6, kg: 40, rest: 120 },
    { ex: "plank", sets: 1, secs: 30, rest: 30 },
    { ex: "affondi-bulgari", sets: 1, reps: 8, kg: 16, rest: 60 },
  ],
};

group("libreria", () => {
  it("ogni scheda usa esercizi conosciuti, con ripetizioni o secondi giusti per il tipo", () => {
    for (const p of PLANS) {
      for (const item of p.items) {
        const ex = EXERCISES.find((e) => e.id === item.ex);
        expect(ex, `${p.id}: ${item.ex}`).toBeDefined();
        if (ex!.mode === "hold") expect(item.secs).toBeGreaterThan(0);
        else expect(item.reps).toBeGreaterThan(0);
        expect(item.sets).toBeGreaterThan(0);
      }
    }
    expect(planById("gambe-forza")?.items.length).toBe(6);
  });
  it("ogni esercizio ha tre indicazioni e un passo dei chili se si carica", () => {
    for (const e of EXERCISES) {
      expect(e.cues.every((c) => c.length > 3)).toBe(true);
      if (e.load === "kg") expect(e.step).toBeGreaterThan(0);
    }
  });
});

group("seduta", () => {
  it("parte dal primo esercizio con i chili dell'ultima volta", () => {
    const s = startSession(plan, { id: "a", now: T0, last: { "squat-bilanciere": { kg: 60 } } });
    expect(s).toMatchObject({ item: 0, set: 0, phase: "work", reps: 6, kg: 60 });
    expect(startSession(plan, { id: "a", now: T0 }).kg).toBe(40);
  });

  it("serie fatta → recupero → serie dopo con gli stessi valori", () => {
    let s = startSession(plan, { id: "a", now: T0 });
    s = adjust(plan, s, "kg", 1); // 42,5
    s = primary(plan, s, T0 + 30_000);
    expect(s).toMatchObject({ phase: "rest", from: T0 + 30_000, until: T0 + 150_000 });
    expect(s.log[0]).toMatchObject({ ex: "squat-bilanciere", reps: 6, kg: 42.5, secs: null });
    expect(tick(plan, s, T0 + 149_000)).toBe(s);
    s = tick(plan, s, T0 + 150_000);
    expect(s).toMatchObject({ phase: "work", item: 0, set: 1, kg: 42.5 });
  });

  it("il plank si avvia, si tiene e si registra da solo", () => {
    let s = startSession(plan, { id: "a", now: T0 });
    s = primary(plan, s, T0);
    s = skipRest(plan, s, T0 + 1000);
    s = primary(plan, s, T0 + 2000);
    s = skipRest(plan, s, T0 + 3000);
    expect(s).toMatchObject({ item: 1, set: 0, phase: "work", secs: 30, kg: 0 });
    s = primary(plan, s, T0 + 10_000);
    expect(s).toMatchObject({ phase: "hold", until: T0 + 40_000 });
    s = tick(plan, s, T0 + 40_000);
    expect(s.phase).toBe("rest");
    expect(s.log[2]).toMatchObject({ ex: "plank", secs: 30, reps: null, kg: null });
  });

  it("fermare il plank prima registra i secondi tenuti", () => {
    let s = goTo(plan, startSession(plan, { id: "a", now: T0 }), 1);
    s = primary(plan, s, T0);
    s = primary(plan, s, T0 + 22_400);
    expect(s.log[0].secs).toBe(22);
  });

  it("l'ultima serie chiude la seduta senza recupero", () => {
    let s = startSession(plan, { id: "a", now: T0 });
    for (let k = 0; k < 4; k++) {
      s = primary(plan, s, T0 + k * 1000);
      if (s.phase === "hold") s = primary(plan, s, T0 + k * 1000 + 500);
      if (s.phase === "rest") s = skipRest(plan, s, T0 + k * 1000 + 600);
    }
    expect(s.phase).toBe("done");
    expect(s.finishedAt).not.toBeNull();
    expect(s.log).toHaveLength(4);
  });

  it("un esercizio saltato torna alla fine", () => {
    let s = startSession(plan, { id: "a", now: T0 });
    s = goTo(plan, s, 2);
    expect(s).toMatchObject({ item: 2, set: 0, kg: 16 });
    s = primary(plan, s, T0);
    expect(s.phase).toBe("rest");
    expect(nextPending(plan, s.log, 2)).toEqual({ item: 0, set: 0 });
    s = skipRest(plan, s, T0 + 1000);
    expect(s).toMatchObject({ item: 0, set: 0, reps: 6, kg: 40 });
  });

  it("«Poi» indica l'esercizio dopo, null quando è l'ultimo rimasto", () => {
    const s = startSession(plan, { id: "a", now: T0 });
    expect(nextExercise(plan, s)).toBe(1);
    const last = { ...s, item: 2, log: [{ ex: "squat-bilanciere", item: 0, set: 0, reps: 6, secs: null, kg: 40, at: 0 }, { ex: "squat-bilanciere", item: 0, set: 1, reps: 6, secs: null, kg: 40, at: 0 }, { ex: "plank", item: 1, set: 0, reps: null, secs: 30, kg: null, at: 0 }] };
    expect(nextExercise(plan, last)).toBeNull();
  });

  it("− / + rispettano i limiti e il passo dell'attrezzo", () => {
    let s = startSession(plan, { id: "a", now: T0 });
    for (let k = 0; k < 30; k++) s = adjust(plan, s, "kg", -1);
    expect(s.kg).toBe(0);
    for (let k = 0; k < 10; k++) s = adjust(plan, s, "reps", -1);
    expect(s.reps).toBe(1);
    const rest = primary(plan, s, T0);
    expect(adjust(plan, rest, "kg", 1)).toBe(rest);
  });

  it("il recupero si allunga e si accorcia, mai prima del suo inizio", () => {
    let s = primary(plan, startSession(plan, { id: "a", now: T0 }), T0);
    s = changeRest(s, 15);
    expect(s.until).toBe(T0 + 135_000);
    s = changeRest(s, -600);
    expect(s.until).toBe(T0);
  });

  it("una seduta aperta si riprende per 6 ore, una finita no", () => {
    const s = startSession(plan, { id: "a", now: T0 });
    expect(resumable(s, "prova", T0 + 3600_000)).toBe(true);
    expect(resumable(s, "altra", T0)).toBe(false);
    expect(resumable(s, "prova", T0 + 7 * 3600_000)).toBe(false);
    expect(resumable(finish(s, T0), "prova", T0)).toBe(false);
    expect(resumable(null, "prova", T0)).toBe(false);
  });
});

group("riepilogo e testo per Intervals", () => {
  const done = () => {
    let s = startSession(plan, { id: "a", now: T0 });
    s = skipRest(plan, primary(plan, s, T0 + 60_000), T0 + 61_000);
    s = adjust(plan, s, "kg", 1);
    s = skipRest(plan, primary(plan, s, T0 + 200_000), T0 + 201_000);
    s = primary(plan, s, T0 + 300_000);
    s = skipRest(plan, primary(plan, s, T0 + 330_000), T0 + 331_000);
    return primary(plan, s, T0 + 600_000);
  };

  it("raggruppa le serie uguali e scrive quelle diverse una per una", () => {
    const s = done();
    expect(s.phase).toBe("done");
    expect(doneLines(plan, s)).toEqual([
      { name: "Squat con bilanciere", text: "6×40 · 6×42,5 kg" },
      { name: "Plank", text: "1 × 30″" },
      { name: "Affondi bulgari", text: "1 × 8 per gamba · 16 kg" },
    ]);
  });

  it("conta tempo, serie e chili sollevati (per gamba due volte)", () => {
    const sum = summary(plan, done(), 0);
    expect(sum).toMatchObject({ secs: 600, sets: 4, plannedSets: 4 });
    expect(sum.kg).toBe(6 * 40 + 6 * 42.5 + 8 * 16 * 2);
  });

  it("il testo dice scheda, serie e chili", () => {
    const text = describe(plan, done(), 0);
    expect(text.split("\n")[0]).toBe("Prova · 4 serie su 4 · 751 kg sollevati");
    expect(text).toContain("- Plank: 1 × 30″");
  });

  it("ricorda i chili dell'ultima serie di ogni esercizio", () => {
    const last = lastLoads(done(), { polpacci: { kg: 10 } }, "2026-12-07");
    expect(last["squat-bilanciere"]).toEqual({ kg: 42.5, reps: 6, date: "2026-12-07" });
    expect(last.plank).toEqual({ kg: 0, secs: 30, date: "2026-12-07" });
    expect(last.polpacci).toEqual({ kg: 10 });
  });

  it("scrive i chili all'italiana", () => {
    expect(kgText(60)).toBe("60");
    expect(kgText(62.5)).toBe("62,5");
    expect(kgText(1.25)).toBe("1,25");
  });
});

group("valori di un esercizio che torna", () => {
  it("riprende i chili usati nella stessa seduta, non quelli dell'ultima volta", () => {
    let s = startSession(plan, { id: "a", now: T0, last: { "squat-bilanciere": { kg: 50 } } });
    s = adjust(plan, s, "kg", 1); // 52,5
    s = primary(plan, s, T0);
    s = goTo(plan, s, 1, { "squat-bilanciere": { kg: 50 } });
    s = goTo(plan, s, 0, { "squat-bilanciere": { kg: 50 } });
    expect(s).toMatchObject({ item: 0, set: 1, kg: 52.5 });
  });
});
