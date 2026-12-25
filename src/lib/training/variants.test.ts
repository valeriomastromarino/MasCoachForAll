import { describe, expect, it } from "vitest";
import type { LibraryWorkout } from "@/lib/calendar";
import { blocksOf, totalSecs } from "./build/model";
import { toIntervalsText } from "./build/intervalsText";
import { classifyWorkout } from "./classify";
import { variantsFor } from "./variants";

const lib = (id: number, name: string, blocks: LibraryWorkout["blocks"]): LibraryWorkout => ({ id, name, type: "Ride", secs: blocks.reduce((a, b) => a + b.secs, 0), tss: null, description: null, blocks });
const vo2Blocks = (): LibraryWorkout["blocks"] => [
  { secs: 600, zone: 2, pct: 0.62 },
  ...Array.from({ length: 5 }, () => [{ secs: 240, zone: 5, pct: 1.17 }, { secs: 240, zone: 1, pct: 0.55 }]).flat(),
  { secs: 480, zone: 1, pct: 0.5 },
];

describe("variantsFor", () => {
  const current = lib(1, "VO2max 5x4'", vo2Blocks());
  const c = classifyWorkout(current);

  it("offers the other VO2max formats, never the one it already is, all still VO2max and near its time", () => {
    const vs = variantsFor({ current: { cls: c.cls, name: current.name, mins: c.mins, id: 1 }, indoor: true, ftp: 250, pool: [c] });
    expect(c.cls).toBe("vo2");
    const keys = vs.map((v) => v.key);
    expect(keys).not.toContain("5x4");
    expect(keys).toEqual(expect.arrayContaining(["4x4", "6x3", "30-30", "40-20", "30-15"]));
    for (const v of vs) {
      expect(classifyWorkout({ ...current, id: -1, name: v.name, blocks: v.blocks }).cls).toBe("vo2");
      expect(Math.abs(v.mins - c.mins)).toBeLessThanOrEqual(Math.max(10, c.mins * 0.15) + 2);
    }
    const thirty = vs.find((v) => v.key === "30-30")!;
    expect(thirty.work).toBe('3 × (10 × 30" a 320 W / 30" a 125 W)');
    expect(thirty.name).toMatch(/^VO2max 30\/30 \d+' Indoor$/);
    // The text Intervals reads: one line per step, a repeat titled "…10x".
    expect(toIntervalsText(thirty.sections)).toMatch(/30\/30 serie 1 10x\n- 30s 125-130%\n- 30s 50%/);
  });

  it("takes a format from the library when it is there", () => {
    const blocks = [{ secs: 600, zone: 2, pct: 0.62 }, ...Array.from({ length: 30 }, () => [{ secs: 30, zone: 6, pct: 1.28 }, { secs: 30, zone: 1, pct: 0.5 }]).flat(), { secs: 1200, zone: 2, pct: 0.65 }];
    const mine = classifyWorkout(lib(7, "VO2 30/30", blocks));
    const vs = variantsFor({ current: { cls: c.cls, name: current.name, mins: c.mins, id: 1 }, indoor: false, ftp: 250, pool: [c, mine] });
    if (mine.cls === "vo2") expect(vs.find((v) => v.key === "30-30")?.lib?.w.id).toBe(7);
  });

  it("builds threshold, sweet spot and Z2 versions of the same type", () => {
    for (const [cls, name, mins] of [["soglia", "Soglia 2x20'", 75], ["sweetspot", "Sweet spot 3x12'", 70], ["tempo", "Tempo 3x20'", 90], ["z2", "Z2 2h", 120], ["anaerobico", "Anaerobico 8x1'", 60]] as const) {
      const vs = variantsFor({ current: { cls, name, mins }, indoor: false, ftp: 250, pool: [] });
      expect(vs.length, cls).toBeGreaterThanOrEqual(2);
      for (const v of vs) {
        expect(classifyWorkout({ id: -1, name: v.name, type: "Ride", secs: totalSecs(v.sections), tss: null, description: null, blocks: blocksOf(v.sections) }).cls, `${cls} ${v.key}`).toBe(cls);
      }
    }
  });

  it("a version stays where the session is ridden: none made for the other place (25 December 2026)", () => {
    const pool = [
      c,
      classifyWorkout({ ...lib(21, "VO2 A · 1h", vo2Blocks()), where: "indoor" }),
      classifyWorkout({ ...lib(22, "VO2 B · 1h", vo2Blocks()), where: "outdoor" }),
      classifyWorkout({ ...lib(23, "VO2 C · 1h", vo2Blocks()), where: "both" }),
    ];
    const ids = (indoor: boolean) => variantsFor({ current: { cls: c.cls, name: current.name, mins: c.mins, id: 1 }, indoor, ftp: 250, pool, libraryOnly: true }).map((v) => v.lib!.w.id).sort();
    expect(ids(true)).toEqual([21, 23]);
    expect(ids(false)).toEqual([22, 23]);
  });

  it("with the library only, never builds a session: the library ones of the same type and time (19 December 2026)", () => {
    const pool = [
      c,
      classifyWorkout(lib(11, "VO2 Max Intervals · 1h", vo2Blocks())),
      classifyWorkout(lib(12, "Short VO2 · 1h · 120-125% 100rpm", vo2Blocks())),
      classifyWorkout(lib(13, "Much longer VO2 · 3h", [...vo2Blocks(), { secs: 7200, zone: 2, pct: 0.65 }])),
    ];
    const vs = variantsFor({ current: { cls: c.cls, name: current.name, mins: c.mins, id: 1 }, indoor: false, ftp: 250, pool, libraryOnly: true });
    expect(vs.every((v) => v.lib)).toBe(true);
    expect(vs.map((v) => v.lib!.w.id).sort()).toEqual([11, 12]);
    expect(vs.map((v) => v.label).sort()).toEqual(["Short VO2 · 120-125% 100rpm", "VO2 Max Intervals"]);
  });
});
