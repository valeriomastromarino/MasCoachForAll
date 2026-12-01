import { describe, expect, it } from "vitest";
import { isTestId, newFtps, RAMP_STEP_W, rampFailing, rampShouldEnd, rampStart, testIntervalsText, testKindOfName, testOutcome, testWorkout } from "./fitnessTests";
import type { Recording, Sample } from "./recording";

const rec = (samples: Partial<Sample>[]): Recording => ({
  id: "rulli-1",
  eventId: "test-rampa",
  name: "Test",
  startedAt: 0,
  samples: samples.map((s, i) => ({ t: i * 1000, power: null, hr: null, cadence: 90, speed: null, distance: 0, target: null, ...s })),
  rr: [],
  laps: [0],
  pauses: [],
  status: "finished",
});

describe("testWorkout", () => {
  it("builds the ramp from 40% of the FTP, +20 W a minute, with the ramp steps marked", () => {
    const w = testWorkout("rampa", 250, "2026-12-04");
    expect(w.test).toBe("rampa");
    expect(isTestId(w.id)).toBe(true);
    const ramp = w.steps.filter((s) => s.rampTest);
    expect(ramp[0].from).toBe(100);
    expect(ramp[1].from - ramp[0].from).toBe(RAMP_STEP_W);
    expect(ramp.every((s) => s.secs === 60 && !s.free)).toBe(true);
    expect(w.steps.at(-1)!.rampTest).toBeUndefined();
  });

  it("rides the all-out parts of the 20' and CP tests in resistance", () => {
    const t20 = testWorkout("20", 250, "2026-12-04");
    expect(t20.steps.filter((s) => s.free).map((s) => s.secs)).toEqual([300, 1200]);
    const cp = testWorkout("cp", 250, "2026-12-04");
    expect(cp.steps.filter((s) => s.free).map((s) => s.secs)).toEqual([180, 720]);
  });

  it("recognises a test planned on Intervals by its name and writes a text Intervals reads", () => {
    expect(testKindOfName("Test rampa (MasCoach)")).toBe("rampa");
    expect(testKindOfName("Rampa di Gigi")).toBeNull();
    expect(testIntervalsText("rampa", 250)).toContain("- 1m 100w\n- 1m 120w");
  });
});

describe("ramp end", () => {
  it("ends after 5 seconds of cadence under 60, or of power under 75% without cadence", () => {
    let s = 0;
    for (const c of [58, 55, 52, 50]) s = rampFailing(s, c, 300, 320);
    expect(rampShouldEnd(s)).toBe(false);
    s = rampFailing(s, 48, 300, 320);
    expect(rampShouldEnd(s)).toBe(true);
    expect(rampFailing(3, 85, 100, 320)).toBe(0);
    expect(rampFailing(4, null, 200, 320)).toBe(5);
  });
});

describe("testOutcome", () => {
  it("ramp: MAP from the last full minute plus the fraction of the next, FTP from the MAP", () => {
    const start = rampStart(250);
    const samples: Partial<Sample>[] = [];
    // 12 full minutes (100 → 320 W) and 30" at 340 W; HR climbs with a bend near the end.
    for (let m = 0; m < 12; m++) for (let s = 0; s < 60; s++) samples.push({ target: start + 20 * m, power: start + 20 * m, hr: 110 + m * 4.5 - (m > 8 ? (m - 8) * 1.5 : 0) });
    for (let s = 0; s < 30; s++) samples.push({ target: 340, power: 330, hr: 166 });
    const o = testOutcome("rampa", rec(samples), 250, 173);
    expect(o.ok).toBe(true);
    if (!o.ok) return;
    expect(o.map).toBe(330);
    expect(o.low).toBeLessThan(o.ftp);
    expect(o.high).toBeGreaterThan(o.ftp);
    // Without a chest strap only the MAP counts: 73–77% of 330 W.
    const noHr = testOutcome("rampa", rec(samples.map((x) => ({ ...x, hr: null }))), 250, 173);
    expect(noHr.ok && noHr.ftp).toBe(248);
  });

  it("ramp too short: says why", () => {
    const o = testOutcome("rampa", rec([{ target: 100, power: 100 }, { target: 120, power: 120 }]), 250, 173);
    expect(o.ok).toBe(false);
  });

  it("20': 95% of the best 20 minutes", () => {
    const samples = [...Array(600).fill({ power: 150 }), ...Array(1200).fill({ power: 270 }), ...Array(300).fill({ power: 120 })];
    const o = testOutcome("20", rec(samples), 250, null);
    expect(o.ok && o.ftp).toBe(257);
  });

  it("CP: critical power and W′ from the best 3' and 12'", () => {
    const samples = [...Array(300).fill({ power: 150 }), ...Array(180).fill({ power: 340 }), ...Array(1200).fill({ power: 120 }), ...Array(720).fill({ power: 270 }), ...Array(300).fill({ power: 120 })];
    const o = testOutcome("cp", rec(samples), 250, null);
    expect(o.ok).toBe(true);
    if (!o.ok) return;
    // CP = (270×720 − 340×180) / 540 = 246,7; W′ = (340 − 246,7) × 180 = 16,8 kJ.
    expect(o.cp).toBe(247);
    expect(o.wPrimeKj).toBe(16.8);
  });
});

describe("newFtps", () => {
  it("keeps the gap between road and trainer", () => {
    expect(newFtps(256, 250, 260)).toEqual({ indoor: 256, outdoor: 266 });
    expect(newFtps(256, null, 260)).toEqual({ indoor: 256, outdoor: 256 });
  });
});
