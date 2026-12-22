import { afterEach, describe, expect, it, vi } from "vitest";
import { demoWorkout } from "@/lib/player/load";
import { START_LEVEL } from "@/lib/player/session";
import type { PlayerWorkout } from "@/lib/player/timeline";
import { PlayerEngine } from "./engine";

// The engine's clock is private: drive it like the 1-second timer does, with trainer and strap readings set by hand.
type Inside = {
  step: () => void;
  trainerData: { power: number | null; cadence: number | null; speedKmh: number | null } | null;
  trainerAt: number;
  hrStrap: { onBeat: (hr: number, rr: number[]) => void; status: string };
};

/** Seconds on the trainer without the strap sending anything. */
function rideNoBeats(engine: PlayerEngine, secs: number, power: number, cadence: number) {
  const e = engine as unknown as Inside;
  for (let i = 0; i < secs; i++) {
    e.trainerData = { power, cadence, speedKmh: 30 };
    e.trainerAt = Date.now();
    e.step();
  }
}

function ride(engine: PlayerEngine, secs: number, power: number, cadence: number, hr = 130) {
  const e = engine as unknown as Inside;
  for (let i = 0; i < secs; i++) {
    e.trainerData = { power, cadence, speedKmh: 30 };
    e.trainerAt = Date.now();
    e.hrStrap.onBeat(hr, [60000 / hr]);
    e.step();
  }
}

describe("player engine", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("records only the seconds ridden, pauses by itself and keeps the RR intervals", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    engine.play(); // pressing play before pedalling must not lose the start
    ride(engine, 20, 150, 90);
    ride(engine, 6, 0, 0); // stopped: 3 s later the session pauses by itself
    ride(engine, 10, 160, 88);
    const v = engine.getView();
    expect(v.recording).toBe(true);
    expect(v.session.autoPaused).toBe(false);
    const rec = engine.recording()!;
    expect(rec.samples.length).toBe(20 + 2 + 10); // two still seconds ridden before the pause
    expect(rec.pauses).toHaveLength(1);
    expect(rec.pauses[0].to).not.toBeNull();
    expect(rec.rr.length).toBe(35); // every beat from the first second ridden on
    expect(v.session.pos).toBe(32);
  });

  it("moves the ERG target and the resistance step from the buttons", () => {
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    const base = engine.getView().target;
    engine.adjust(1);
    engine.adjust(1);
    expect(engine.getView().target).toBe(base + 10);
    engine.setMode("resistance");
    expect(engine.getView().levels).toHaveLength(21); // 0–20 without a trainer's own range
    engine.adjust(-1);
    expect(engine.getView().session.level).toBe(START_LEVEL - 1);
    for (let i = 0; i < 20; i++) engine.adjust(1);
    expect(engine.getView().session.level).toBe(20);
  });

  it("keeps the resistance and the sprint at the same place when the trainer brings its own, shorter scale", () => {
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    engine.setMode("resistance");
    expect(engine.getView().session.level).toBe(START_LEVEL); // 6 of 20
    // The trainer connects with 10 steps of its own (0–10 by 1).
    const t = engine.trainer as unknown as { levels: number[]; status: string; changed: () => void };
    t.levels = Array.from({ length: 11 }, (_, k) => k);
    t.status = "connected";
    t.changed();
    expect(engine.getView().session.level).toBe(3); // not 6 of 10, much harder than 6 of 20
    expect(engine.getView().levels).toHaveLength(11);
    const sent: unknown[] = [];
    engine.trainer.setTarget = (x) => void sent.push(x);
    engine.adjust(1);
    expect(sent.at(-1)).toEqual({ mode: "resistance", level: 4 });
    // A sprint level picked on this trainer is saved with its scale.
    engine.setSprint({ level: 7 });
    expect(engine.getView().sprint.cfg).toMatchObject({ level: 7, levels: 10 });
  });

  it("keeps ERG through the sprint warning and switches to resistance only when the sprint starts", () => {
    const step = (index: number, start: number, secs: number, w: number) =>
      ({ index, start, secs, from: w, to: w, ramp: false, cadence: null, label: null, zone: w > 400 ? 7 : 2 });
    const workout: PlayerWorkout = {
      id: "sprint-test", name: "Sprint", date: "2026-12-03", ftp: 250, description: null, totalSecs: 100,
      steps: [step(0, 0, 30, 200), step(1, 30, 10, 600), step(2, 40, 60, 200)],
    };
    const engine = new PlayerEngine(workout);
    const t = engine.trainer as unknown as { status: string };
    t.status = "connected";
    const sent: { mode: string }[] = [];
    engine.trainer.setTarget = (x) => void sent.push(x as { mode: string });
    engine.setSprint({ on: true, watts: 450, leadSecs: 5, maxStepSecs: 30 });
    ride(engine, 27, 200, 90); // inside the 5-second warning
    expect(engine.getView().sprint.phase).toBe("warn");
    expect(sent.at(-1)?.mode).toBe("erg");
    ride(engine, 4, 200, 90); // the sprint step has started
    expect(engine.getView().sprint.phase).toBe("go");
    expect(sent.at(-1)?.mode).toBe("resistance");
    ride(engine, 12, 200, 90); // after the sprint ERG comes back
    expect(sent.at(-1)?.mode).toBe("erg");
    // The seconds of the warning keep their ERG target in the file; the sprint has none.
    const samples = engine.recording()!.samples;
    expect(samples[27].target).toBe(200);
    expect(samples[32].target).toBeNull();
  });

  it("obeys the buttons of the Zwift Click, and ignores them when the ride is over", () => {
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    const press = (b: string) => (engine.click as unknown as { onPress: (b: string) => void }).onPress(b);
    const base = engine.getView().target;
    press("plus");
    press("plus");
    press("b");
    expect(engine.getView().target).toBe(base + 5);
    press("z");
    expect(engine.getView().session.mode).toBe("resistance");
    press("plus");
    expect(engine.getView().session.level).toBe(START_LEVEL + 1);
    press("z");
    expect(engine.getView().session.mode).toBe("erg");
    press("a");
    expect(engine.getView().session.status).toBe("running");
    press("a");
    expect(engine.getView().session.status).toBe("paused");
    press("y");
    expect(engine.getView().session.stepIndex).toBe(1);
    for (let i = 0; i < 40 && engine.getView().session.status !== "done"; i++) press("y");
    press("a");
    press("z");
    expect(engine.getView().session).toMatchObject({ status: "done", mode: "erg" });
  });

  it("finishes: keeps the session when the upload fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "offline" }), { status: 502 })));
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    ride(engine, 30, 200, 90);
    await engine.finish();
    const v = engine.getView();
    expect(v.session.status).toBe("done");
    expect(v.finished?.status).toBe("finished");
    expect(v.finished?.error).toBe("offline");
  });

  it("ends and keeps the ride when the last step is skipped", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "offline" }), { status: 502 })));
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    ride(engine, 20, 150, 90);
    for (let i = 0; i < 20 && engine.getView().session.status !== "done"; i++) engine.skip(1);
    expect(engine.getView().session.status).toBe("done");
    await vi.waitFor(() => expect(engine.getView().finished?.status).toBe("finished"));
    expect(engine.getView().finished?.samples).toHaveLength(20);
  });

  it("drops the DFA α1 when the strap is not connected, instead of showing and recording a stale one", () => {
    const engine = new PlayerEngine(demoWorkout(250, "2026-10-31"));
    const e = engine as unknown as Inside;
    e.hrStrap.status = "connected";
    ride(engine, 10, 150, 90);
    expect(engine.getView().dfa).not.toBeNull();
    e.hrStrap.status = "lost";
    rideNoBeats(engine, 5, 150, 90);
    expect(engine.getView().dfa).toBeNull();
    expect(engine.recording()!.samples.at(-1)?.dfa ?? null).toBeNull();
  });

  it("keeps the ridden-power line to the profile's resolution on long rides", () => {
    const long: PlayerWorkout = {
      id: "lunga",
      name: "Lunga",
      date: "2026-10-31",
      ftp: 250,
      description: null,
      steps: [{ index: 0, start: 0, secs: 10800, from: 150, to: 150, ramp: false, cadence: null, label: null, zone: 2 }],
      totalSecs: 10800,
    };
    const engine = new PlayerEngine(long);
    rideNoBeats(engine, 3600, 160, 90);
    const trace = engine.getView().trace;
    expect(trace.length).toBeLessThanOrEqual(Math.ceil(3600 / 10.8) + 1);
    expect(trace.every((p) => p.w === 160)).toBe(true);
    expect(engine.recording()!.samples).toHaveLength(3600);
  });
});
