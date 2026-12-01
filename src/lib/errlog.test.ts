import { describe, expect, it } from "vitest";
import { addEntry, decodeLog, encodeLog, ERRLOG_MAX, type ErrEntry, formatLog, recentCount, resolveArea, sanitize, shortStack } from "./errlog";

const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 8, min)).toISOString();

describe("sanitize", () => {
  it("never keeps keys, tokens, passwords, e-mail or coordinates", () => {
    const s = sanitize(
      "GET https://intervals.icu/api/v1/athlete/i123/wellness?oldest=2026-01-01&key=abc failed; Authorization: Basic QVBJX0tFWTpzZWdyZXRvbHVuZ28xMjM0NTY3ODk= " +
        "password=Segreta99 token: 4f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c user atleta@example.com at 43.0712, 11.5534",
    );
    expect(s).not.toMatch(/oldest|key=abc|QVBJ|Segreta99|4f9a8b7c|atleta@|43.0712|11.5534/);
    expect(s).toContain("https://intervals.icu/api/v1/athlete/i123/wellness?…");
  });

  it("cuts long text", () => {
    expect(sanitize("a ".repeat(500), 50)).toHaveLength(50);
  });
});

describe("addEntry", () => {
  it("puts the newest on top and merges the same error within an hour", () => {
    let l: ErrEntry[] = [];
    l = addEntry(l, { at: at(0), area: "Intervals", level: "errore", message: "Intervals non risponde" });
    l = addEntry(l, { at: at(5), area: "Strava", level: "errore", message: "Strava non ha ricevuto la seduta" });
    l = addEntry(l, { at: at(10), area: "Intervals", level: "errore", message: "Intervals non risponde" });
    expect(l.map((e) => [e.area, e.count])).toEqual([
      ["Intervals", 2],
      ["Strava", 1],
    ]);
    l = addEntry(l, { at: at(80), area: "Intervals", level: "errore", message: "Intervals non risponde" });
    expect(l).toHaveLength(3);
  });

  it("keeps at most 200 events", () => {
    let l: ErrEntry[] = [];
    for (let i = 0; i < ERRLOG_MAX + 20; i++) l = addEntry(l, { at: at(i), area: "Pagina", level: "errore", message: `errore ${i}` });
    expect(l).toHaveLength(ERRLOG_MAX);
    expect(l[0].message).toBe(`errore ${ERRLOG_MAX + 19}`);
  });
});

describe("resolveArea, recentCount", () => {
  it("marks the last open problem of an area as solved and counts only open ones", () => {
    let l = addEntry([], { at: at(0), area: "Strava", level: "errore", message: "Strava non ha ricevuto la seduta" });
    l = addEntry(l, { at: at(1), area: "Rulli", level: "avviso", message: "Il rullo ha rifiutato la resistenza" });
    expect(recentCount(l, at(2))).toEqual({ errors: 1, warnings: 1 });
    l = resolveArea(l, "Strava", at(5), "riprovato, riuscito");
    expect(l.find((e) => e.area === "Strava")!.level).toBe("risolto");
    expect(l.find((e) => e.area === "Strava")!.detail).toContain("riprovato, riuscito");
    expect(recentCount(l, at(6))).toEqual({ errors: 0, warnings: 1 });
  });
});

describe("encodeLog / decodeLog", () => {
  it("reads back what it wrote, with a text a person can read", () => {
    const l = addEntry([], { at: at(0), area: "Pagina", level: "errore", message: "La pagina Stagione si è chiusa", detail: "TypeError: x is undefined", path: "/stagione" });
    const meta = { version: "1.0.20261201", device: "Android", savedAt: at(1) };
    const text = encodeLog(l, meta);
    expect(text.startsWith("Registro errori di MasCoach")).toBe(true);
    expect(text).toContain("[errore] 2026-12-01 08:00 · Pagina · /stagione");
    expect(decodeLog(text).entries).toEqual(l);
    expect(decodeLog("nota a mano").entries).toEqual([]);
    expect(formatLog([], meta)).toContain("Nessun problema");
  });
});

describe("shortStack", () => {
  it("keeps the first lines and only the file names", () => {
    const s = shortStack("TypeError: boom\n    at f (http://localhost:3000/_next/static/chunks/app_page.js:10:5)\n    at g (file:///android_asset/public/index-abc.js:1:2)\n    at h\n    at i");
    expect(s).toBe("TypeError: boom\nat f (app_page.js:10:5)\nat g (index-abc.js:1:2)\nat h");
  });
});
