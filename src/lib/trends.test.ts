import { describe, expect, it } from "vitest";
import type { EfficiencyRide } from "./insights";
import { planFromToday, type SeasonSetup } from "./training/season";
import { ctlProjection, curveCompare, decouplingTrend } from "./trends";

const ride = (date: string, minutes: number, decoupling: number | null): EfficiencyRide => ({
  id: date,
  date,
  name: "Lunga",
  minutes,
  IF: 0.68,
  ef: 1.5,
  decoupling,
  efAvg: null,
});

describe("decouplingTrend", () => {
  it("keeps only rides of two hours or more and averages the last three", () => {
    const t = decouplingTrend([ride("2026-09-01", 90, 2), ride("2026-09-08", 150, 8), ride("2026-09-15", 130, 7), ride("2026-09-22", 180, 6), ride("2026-09-29", 120, null)]);
    expect(t.points.map((p) => p.decoupling)).toEqual([8, 7, 6]);
    expect(t.now).toBe(7);
    expect(t.then).toBeNull();
    expect(t.verdict).toBe("da-costruire");
  });

  it("sees the base getting better when the last three are a point or more below the first three", () => {
    const vals = [8.1, 7.4, 6.9, 5.2, 4.6, 4.3, 3.9];
    const t = decouplingTrend(vals.map((d, i) => ride(`2026-10-${String(i + 1).padStart(2, "0")}`, 150, d)));
    expect(t.then).toBe(7.5);
    expect(t.now).toBe(4.3);
    expect(t.verdict).toBe("migliora");
    expect(t.headline).toContain("base solida");
  });

  it("leaves out values a steady ride cannot give (hills, MTB, a harder second half)", () => {
    const t = decouplingTrend([ride("2026-11-01", 233, -16.4), ride("2026-11-07", 170, 4.1), ride("2026-11-21", 227, 24.1), ride("2026-11-28", 168, -4.9)]);
    expect(t.points.map((p) => p.decoupling)).toEqual([4.1, -4.9]);
    expect(t.skipped).toBe(2);
  });

  it("says when it is getting worse, and when there is nothing to read", () => {
    const t = decouplingTrend([3, 3.5, 3, 5, 6, 6.5].map((d, i) => ride(`2026-10-0${i + 1}`, 150, d)));
    expect(t.verdict).toBe("peggiora");
    expect(decouplingTrend([]).verdict).toBe("pochi-dati");
  });
});

describe("curveCompare", () => {
  const curve = (f: (s: number) => number) => [5, 15, 60, 300, 1200, 3600].map((secs) => ({ secs, watts: f(secs) }));
  const now = curve((s) => ({ 5: 980, 15: 760, 60: 420, 300: 300, 1200: 258, 3600: 225 })[s]!);
  const old = curve((s) => ({ 5: 1010, 15: 740, 60: 395, 300: 288, 1200: 244, 3600: 212 })[s]!);

  it("gives the change at sprint, 1', 5' and 20'", () => {
    const c = curveCompare(now, old);
    expect(c.marks.map((m) => m.delta)).toEqual([-30, 25, 12, 14]);
    expect(c.headline).toBe("Meglio di un anno fa su 1', 5' e 20', peggio sullo sprint");
  });

  it("finds a duration Intervals skipped by the nearest one within 10%", () => {
    const c = curveCompare([{ secs: 1180, watts: 250 }], [{ secs: 1200, watts: 250 }]);
    expect(c.marks[3].now).toBe(250);
    expect(c.headline).toBe("Come un anno fa");
  });

  it("says so when there is no curve a year ago", () => {
    const c = curveCompare(now, []);
    expect(c.hasYearAgo).toBe(false);
    expect(c.headline).toContain("Un anno fa");
  });
});

describe("ctlProjection", () => {
  const today = "2026-12-01";
  const pmc = Array.from({ length: 120 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 1) - (119 - i) * 86400000).toISOString().slice(0, 10);
    return { date: d, ctl: 40 + i * 0.1, atl: 45, tsb: -5, load: 50 };
  });
  const setup: SeasonSetup = { start: "2026-11-05", horizonWeeks: 40, raceA: null, peak: { start: "2027-05-08", weeks: 8 }, ramp: "bilanciato", stops: [], maxHours: 10 };
  const fmtDay = (iso: string) => iso;

  it("shows the CTL done each week and where the plan leads at the start of the peak", () => {
    const plan = planFromToday(setup, today, 51.9, []);
    const p = ctlProjection(pmc, plan, today, fmtDay, setup.peak!.start);
    expect(p.rows.filter((r) => r.done !== null)).toHaveLength(13);
    expect(p.peakStart).toBe("2027-05-03");
    expect(p.atPeak).toBeGreaterThan(60);
    // Skipping one session in five ends lower, never higher.
    expect(p.atPeakLow!).toBeLessThan(p.atPeak!);
    for (const r of p.rows) if (r.band) expect(r.band[0]).toBeLessThanOrEqual(r.band[1]);
    expect(p.headline).toMatch(/^Al picco \(2027-05-08\) arrivi a \d+ \(\+\d+ da oggi\)/);
  });

  it("without a Season only shows what was done", () => {
    const p = ctlProjection(pmc, null, today, fmtDay);
    expect(p.hasPlan).toBe(false);
    expect(p.rows.every((r) => r.date <= today)).toBe(true);
    expect(p.headline).toContain("Imposta la Stagione");
  });
});
