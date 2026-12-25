// Where the week is ridden (25 December 2026): «Rulli» from Monday to Friday, Saturday and Sunday always outdoors, or
// «Outdoor» every day. The library here carries labels, like the Road Cycling Academy one, and no «Indoor» in the names.
import { describe, expect, it } from "vitest";
import type { CalendarWorkout, LibraryWorkout, SessionPlace } from "@/lib/calendar";
import { addDays, weekStart } from "@/lib/dates";
import { zoneOfFraction } from "@/lib/workout";
import { classifyWorkout } from "./classify";
import { planFromToday, type SeasonSetup, type WeekdayPlace } from "./season";
import { pickedIndoors, planWeek, seasonPlace, suggestWorkout, type SuggestInput, type SuggestProfile, weekday } from "./suggest";
import { seasonWeeks, withWeekdayPlace } from "./weeks";

let id = 0;
/** Blocks as [minutes, fraction of FTP]. */
function wp(name: string, where: SessionPlace | undefined, blocks: [number, number][], tss: number): LibraryWorkout {
  return { id: ++id, name, type: "Ride", secs: Math.round(blocks.reduce((s, b) => s + b[0] * 60, 0)), tss, description: null, blocks: blocks.map(([m, pct]) => ({ secs: Math.round(m * 60), zone: zoneOfFraction(pct), pct })), ...(where ? { where } : {}) };
}
const rep = (n: number, work: [number, number], rest: [number, number]) => Array.from({ length: n }, () => [work, rest]).flat() as [number, number][];
const vo2 = (warm: number): [number, number][] => [[warm, 0.6], ...rep(5, [3, 1.15], [3, 0.5]), [10, 0.5]];
const sweet = (warm: number): [number, number][] => [[warm, 0.6], ...rep(3, [10, 0.9], [4, 0.5]), [5, 0.5]];
const LIB: LibraryWorkout[] = [
  wp("Recovery · 45'", "both", [[45, 0.5]], 18),
  wp("Zone 2 trainer · 55'", "indoor", [[10, 0.55], [40, 0.68], [5, 0.5]], 38),
  wp("Zone 2 road · 1h", "outdoor", [[10, 0.55], [45, 0.68], [5, 0.5]], 41),
  wp("Zone 2 road · 1h30'", "outdoor", [[10, 0.55], [70, 0.68], [10, 0.5]], 63),
  wp("Zone 2 · 2h", "both", [[15, 0.55], [95, 0.68], [10, 0.5]], 85),
  wp("Zone 2 trainer · 1h30'", "indoor", [[10, 0.55], [70, 0.68], [10, 0.5]], 63),
  wp("Long ride · 3h", "outdoor", [[15, 0.55], [150, 0.68], [15, 0.5]], 130),
  wp("VO2 trainer · 55'", "indoor", vo2(15), 62),
  wp("VO2 road · 1h15'", "outdoor", vo2(35), 78),
  wp("Sweet spot trainer · 1h", "indoor", sweet(13), 57),
  wp("Sweet spot road · 1h20'", "outdoor", sweet(33), 78),
];
const where = new Map(LIB.map((w) => [w.id, w.where]));
const of = (name: string) => LIB.find((w) => w.name === name)!;
const SHEET: SuggestProfile = { giorni: [1, 2, 3, 5, 6], lunga: "Domenica", intervalliDove: "Rulli", z2Dove: "Fuori", ruliMax: "1 h", sedutaMin: "45 min", durataFeriali: "2 h", durataWeekend: "5 h", disciplina: "Strada" };
const TODAY = "2026-11-10"; // a Tuesday
const setup: SeasonSetup = { start: "2026-11-05", horizonWeeks: 20, raceA: null, peak: { start: "2027-03-01", weeks: 4 }, ramp: "prudente", stops: [], maxHours: 10 };
const base: SuggestInput = { date: TODAY, readiness: "verde", tsbYesterday: -5, ctl: 40, recent: [], library: LIB, profile: SHEET, phenotype: null, ftp: 240, indoorFtp: 230 };
const planOf = (weekdayPlace?: WeekdayPlace) => planFromToday({ ...setup, ...(weekdayPlace ? { weekdayPlace } : {}) }, TODAY, 40);
const weeksOf = (s: SeasonSetup, over: Partial<SuggestInput> = {}, calendar: CalendarWorkout[] = []) =>
  seasonWeeks({ plan: planFromToday(s, TODAY, 40), setup: s, today: TODAY, base: { ...base, ...over }, calendar, done: [], weeks: 8 });
const main = (s: ReturnType<typeof suggestWorkout>) => {
  if (s.kind !== "workout") throw new Error(`atteso un allenamento, ricevuto: ${s.reason}`);
  return s.main;
};
const at = (date: string, over: Partial<SuggestInput> = {}) => main(suggestWorkout({ ...base, date, ...over }));

describe("seasonPlace", () => {
  it("«Rulli» holds from Monday to Friday, «Outdoor» every day, nothing when not chosen", () => {
    const monday = weekStart(TODAY);
    const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    expect(week.map((d) => seasonPlace({ weekdayPlace: "indoor" }, d))).toEqual(["indoor", "indoor", "indoor", "indoor", "indoor", "outdoor", "outdoor"]);
    expect(new Set(week.map((d) => seasonPlace({ weekdayPlace: "outdoor" }, d)))).toEqual(new Set(["outdoor"]));
    expect(seasonPlace({}, TODAY)).toBeNull();
    expect(seasonPlace(null, TODAY)).toBeNull();
    // The plan carries the choice, so every page and the connector follow it.
    expect(planOf("indoor").weekdayPlace).toBe("indoor");
    expect(planOf().weekdayPlace).toBeUndefined();
  });
});

describe("the season's weeks on the chosen place", () => {
  const rides = (s: SeasonSetup, over: Partial<SuggestInput> = {}) => weeksOf(s, over).flatMap((w) => w.days.filter((d) => d.kind === "prop"));

  it("«Rulli»: every weekday on the trainer within its time, every weekend ride outdoors, no session made for the other place", () => {
    const days = rides({ ...setup, weekdayPlace: "indoor" });
    expect(days.length).toBeGreaterThan(25);
    for (const d of days) {
      const weekend = weekday(d.date) >= 5;
      expect(d.indoor, `${d.date} ${d.name}`).toBe(!weekend);
      if (weekend) expect(where.get(d.workout!.id)).not.toBe("indoor");
      else expect(d.mins!).toBeLessThanOrEqual(65);
    }
    // The easy days too: until 25 December they were always outdoors.
    expect(days.some((d) => weekday(d.date) < 5 && !d.c!.quality)).toBe(true);
  });

  it("«Outdoor»: no session on the trainer, whatever the sheet says of the intervals", () => {
    const days = rides({ ...setup, weekdayPlace: "outdoor" });
    expect(days.every((d) => !d.indoor && where.get(d.workout!.id) !== "indoor")).toBe(true);
    expect(days.some((d) => d.c!.quality)).toBe(true);
  });

  it("not chosen: the sheet decides as before, intervals on the trainer and the long ride outdoors", () => {
    const days = rides(setup);
    expect(days.filter((d) => d.c!.quality).every((d) => d.indoor)).toBe(true);
    expect(days.filter((d) => d.slot === "long").every((d) => !d.indoor)).toBe(true);
  });

  it("the long ride on the trainer is a Z2 of the time accepted there, never an empty day nor «Gara A»", () => {
    const weeks = weeksOf(setup, { profile: { ...SHEET, z2Dove: "Rulli" } });
    const sundays = weeks.slice(1).map((w) => w.days[6]);
    for (const d of sundays) {
      expect(d, d.date).toMatchObject({ kind: "prop", slot: "long", indoor: true });
      expect(d.mins!).toBeLessThanOrEqual(65);
    }
    // With nothing at all in the library the day says so; it is not a race.
    const empty = weeksOf(setup, { library: [] });
    expect(empty.flatMap((w) => w.days).some((d) => d.kind === "race")).toBe(false);
  });

  it("a session on the calendar with the trainer mark shows on the trainer, even with the type «Ride»", () => {
    const wed = addDays(weekStart(TODAY), 9);
    const ev: CalendarWorkout = { id: "9", date: wed, name: "Tempo con scatti", type: "Ride", secs: 3600, tss: 60, description: null, blocks: [], coach: null, indoor: true };
    expect(weeksOf(setup, {}, [ev])[1].days[2]).toMatchObject({ kind: "cal", indoor: true });
    expect(weeksOf(setup, {}, [{ ...ev, indoor: undefined }])[1].days[2]).toMatchObject({ kind: "cal", indoor: false });
  });
});

describe("a place asked for one day", () => {
  const easyDay = addDays(TODAY, 1);
  // Yesterday a quality session: the day is easy whatever the week holds.
  const recent = [{ date: TODAY, name: "VO2", IF: 0.88, tss: 62, movingTime: 3300, hard: true, quality: true }];

  it("wins over the season's, also at the weekend", () => {
    const season = planOf("indoor");
    const sat = addDays(TODAY, 4);
    expect(at(easyDay, { season, recent }).indoor).toBe(true);
    expect(at(easyDay, { season, recent, place: "outdoor" }).indoor).toBe(false);
    expect(at(sat, { season }).indoor).toBe(false);
    expect(at(sat, { season, place: "indoor" }).indoor).toBe(true);
  });

  it("«Rulli» on an easy day always finds a ride (it used to answer that the library had nothing)", () => {
    const s = at(easyDay, { season: planOf(), recent, place: "indoor" });
    expect(s).toMatchObject({ indoor: true, cls: "z2" });
    expect(s.workout.name).toBe("Zone 2 trainer · 55'");
    // Without one made for the trainer, a road ride short enough does.
    const noTrainer = LIB.filter((w) => w.where !== "indoor" && w.where !== "both");
    expect(at(easyDay, { season: planOf(), recent, place: "indoor", library: noTrainer }).workout.name).toBe("Zone 2 road · 1h");
  });

  it("«Rulli» on the day of the long ride gives a ride that fits the trainer", () => {
    const sunday = addDays(TODAY, 5);
    const s = at(sunday, { season: planOf("indoor"), place: "indoor" });
    expect(s.indoor).toBe(true);
    expect(s.mins).toBeLessThanOrEqual(65);
  });

  it("is for that day only: the rest of the week keeps the season's place", () => {
    const week = planWeek({ ...base, season: planOf("indoor"), place: "outdoor" });
    const place = week.flatMap((d) => (d.suggestion?.kind === "workout" ? [[weekday(d.date), d.suggestion.main.indoor]] : []));
    expect(place[0]).toEqual([1, false]);
    expect(place.slice(1).every(([d, indoor]) => indoor === (Number(d) < 5))).toBe(true);
  });

  it("a road VO2max short enough comes before an easy spin made for the trainer", () => {
    const only = [wp("VO2 road short · 55'", "outdoor", vo2(15), 62), of("Recovery · 45'"), of("Zone 2 trainer · 55'")];
    const s = at(TODAY, { season: planOf("indoor"), library: only });
    expect(s).toMatchObject({ cls: "vo2", indoor: true });
  });
});

describe("a session picked by hand", () => {
  const wed = addDays(TODAY, 1);
  const sat = addDays(TODAY, 4);
  const inside = (name: string, date: string, weekdayPlace?: WeekdayPlace) => pickedIndoors(classifyWorkout(of(name)), date, { season: { weekdayPlace }, profile: SHEET });

  it("goes where it was made for, then where the day is ridden", () => {
    expect(inside("Zone 2 trainer · 1h30'", sat, "indoor")).toBe(true);
    expect(inside("Zone 2 · 2h", wed, "indoor")).toBe(true);
    expect(inside("Zone 2 · 2h", sat, "indoor")).toBe(false);
    expect(inside("Zone 2 · 2h", wed, "outdoor")).toBe(false);
    // A road session: on the trainer when it fits its time, outdoors when it is longer.
    expect(inside("Zone 2 road · 1h", wed, "indoor")).toBe(true);
    expect(inside("Sweet spot road · 1h20'", wed, "indoor")).toBe(false);
    // Not chosen: the sheet has the intervals on the trainer.
    expect(inside("VO2 trainer · 55'", wed)).toBe(true);
    expect(inside("Zone 2 · 2h", wed)).toBe(false);
  });

  it("follows the place asked for today; one too long for the trainer gives way", () => {
    const season = planOf("indoor");
    const chosen = [{ date: wed, id: of("Zone 2 road · 1h").id, mine: true }];
    expect(at(wed, { season, chosen })).toMatchObject({ indoor: true, workout: { name: "Zone 2 road · 1h" } });
    expect(at(wed, { season, chosen, place: "outdoor" })).toMatchObject({ indoor: false, workout: { name: "Zone 2 road · 1h" } });
    const long = [{ date: sat, id: of("Long ride · 3h").id, mine: true }];
    expect(at(sat, { season, chosen: long })).toMatchObject({ indoor: false, mins: 180 });
    expect(at(sat, { season, chosen: long, place: "indoor" }).mins).toBeLessThanOrEqual(65);
  });
});

describe("withWeekdayPlace", () => {
  const monday = weekStart(TODAY);
  const fixed: SeasonSetup = {
    ...setup,
    lightWeeks: ["2026-11-23"],
    weekPlans: {
      [monday]: [{ date: monday, id: 1, mine: false }, { date: addDays(monday, 2), id: 2, mine: false }, { date: addDays(monday, 5), id: null, mine: true }],
      [addDays(monday, 7)]: [{ date: addDays(monday, 8), id: 3, mine: false }],
    },
  };

  it("proposes again the days only held from an old proposal, keeps the athlete's own and the days gone", () => {
    const next = withWeekdayPlace(fixed, "indoor", TODAY);
    expect(next.weekdayPlace).toBe("indoor");
    expect(next.weekPlans).toEqual({ [monday]: [{ date: monday, id: 1, mine: false }, { date: addDays(monday, 5), id: null, mine: true }] });
    expect(next).toMatchObject({ start: setup.start, lightWeeks: ["2026-11-23"], peak: setup.peak });
    // The same choice again changes nothing.
    expect(withWeekdayPlace(next, "indoor", TODAY)).toBe(next);
    expect(withWeekdayPlace(setup, "outdoor", TODAY)).toEqual({ ...setup, weekdayPlace: "outdoor" });
  });
});
