import { describe, expect, it } from "vitest";
import { band, powerZone, stepRoles, stepShare } from "./rideScreen";
import type { PlayerStep } from "./timeline";

function steps(list: [number, number, number?][]): PlayerStep[] {
  let t = 0;
  return list.map(([secs, from, to], index) => {
    const s: PlayerStep = { index, start: t, secs, from, to: to ?? from, ramp: to !== undefined && to !== from, cadence: null, label: null, zone: 1 };
    t += secs;
    return s;
  });
}

describe("stepRoles", () => {
  it("names warm-up, repeats, recoveries and cool-down", () => {
    const w = { ftp: 250, steps: steps([[600, 125, 180], [480, 270], [240, 125], [480, 270], [240, 125], [600, 120]]) };
    expect(stepRoles(w)).toEqual(["Riscaldamento", "Ripetuta 1 di 2", "Recupero", "Ripetuta 2 di 2", "Defaticamento", "Defaticamento"]);
  });
  it("counts the stretches of an endurance ride", () => {
    const w = { ftp: 250, steps: steps([[600, 140], [3000, 170], [600, 130]]) };
    expect(stepRoles(w)).toEqual(["Tratto 1 di 3", "Tratto 2 di 3", "Tratto 3 di 3"]);
  });
  it("keeps the coach's line of a test", () => {
    const st = steps([[600, 120], [1200, 250]]);
    st[1] = { ...st[1], free: true, label: "20 minuti a tutta" };
    expect(stepRoles({ ftp: 250, steps: st })[1]).toBe("20 minuti a tutta");
  });
});

describe("power on screen", () => {
  it("finds the zone and the share of FTP", () => {
    expect(powerZone(268, 250)).toBe(5);
    expect(powerZone(124, 250)).toBe(1);
    expect(stepShare(steps([[480, 270]])[0], 250)).toBe("8' al 108%");
    expect(stepShare(steps([[30, 375]])[0], 250)).toBe('30" al 150%');
    expect(stepShare(steps([[600, 125, 188]])[0], 250)).toBe("10' da 50 a 75%");
  });
  it("places the power against the ERG window", () => {
    expect(band(268, 270).state).toBe("nella fascia");
    expect(band(250, 270).state).toBe("sotto");
    expect(band(290, 270).state).toBe("sopra");
    const b = band(270, 270);
    expect(b.at).toBeCloseTo(0.5);
    expect(b.lo).toBeLessThan(0.5);
    expect(b.hi).toBeGreaterThan(0.5);
  });
});
