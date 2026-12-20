"use client";

// Data of the Rulli app (20 December 2026): the whole Intervals library sorted by training zone, this week's calendar,
// the favourites. Everything is read through `apiFetch`, so the same code runs on the site and inside the APK.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { LibraryData } from "@/lib/api/handlers";
import { type CalendarData, ENGINE_FOLDER, isBikeSession, type LibraryWorkout } from "@/lib/calendar";
import { addDays, todayIso, weekStart } from "@/lib/dates";
import { type Classified, classifyWorkout, type WorkoutClass } from "@/lib/training/classify";
import { apiFetch } from "../data/transport";

/** Order and look of the zone rows (approved preview «versione unita»). */
export const CATEGORIES: { cls: WorkoutClass; label: string; sub: string; color: string; zone: string }[] = [
  { cls: "recupero", label: "Recupero", sub: "Z1 · gambe sciolte", color: "var(--z1)", zone: "Z1" },
  { cls: "z2", label: "Fondo", sub: "Z2 · base aerobica", color: "var(--z2)", zone: "Z2" },
  { cls: "tempo", label: "Tempo", sub: "Z3 · ritmo", color: "var(--z3)", zone: "Z3" },
  { cls: "sweetspot", label: "Sweet spot", sub: "88-94% · resistenza", color: "linear-gradient(var(--z3), var(--z4))", zone: "SS" },
  { cls: "soglia", label: "Soglia", sub: "Z4 · FTP", color: "var(--z4)", zone: "Z4" },
  { cls: "vo2", label: "VO2max", sub: "Z5 · motore", color: "var(--z5)", zone: "Z5" },
  { cls: "anaerobico", label: "Anaerobico", sub: "Z6 · scatti lunghi", color: "var(--z6)", zone: "Z6" },
  { cls: "sprint", label: "Sprint", sub: "Z7 · esplosività", color: "var(--z7)", zone: "Z7" },
  { cls: "test", label: "Test", sub: "FTP e benchmark", color: "var(--brand)", zone: "T" },
  { cls: "gara", label: "Pre-gara", sub: "vigilia e scarico", color: "var(--faint)", zone: "G" },
];
export const categoryOf = (cls: string) => CATEGORIES.find((c) => c.cls === cls);

/** Where a workout comes from: the Road Cycling Academy plans, the coach's folder, or the rest of the library. */
export type Source = "rca" | "mc" | "int";
export const SOURCE_LABEL: Record<Source, string> = { rca: "RCA", mc: "MasCoach", int: "Intervals" };

export type Item = { w: LibraryWorkout; c: Classified; src: Source; mins: number; tss: number; key: string };

/** Lower case without accents, for the search box. */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export type Library = { items: Item[]; ftp: number | null };

function toLibrary(data: LibraryData): Library {
  const items: Item[] = [];
  for (const f of data.folders) {
    for (const w of f.workouts) {
      if (!isBikeSession(w) || !w.blocks.length) continue;
      const c = classifyWorkout(w);
      const src: Source = w.folder === ENGINE_FOLDER ? "rca" : w.folder === "MasCoach Coach" ? "mc" : "int";
      items.push({ w, c, src, mins: c.mins, tss: Math.round(w.tss ?? c.tss), key: plain(`${w.name} ${w.folder ?? ""} ${w.description ?? ""}`) });
    }
  }
  items.sort((a, b) => a.mins - b.mins || a.w.name.localeCompare(b.w.name));
  return { items, ftp: data.ftp ?? null };
}

// One read per app start (and per «Aggiorna»): the library is large and changes rarely.
type Load<T> = { data: T | null; error: string | null };
function store<T>(load: () => Promise<T>) {
  let state: Load<T> = { data: null, error: null };
  let busy = false;
  const subs = new Set<() => void>();
  const set = (s: Load<T>) => ((state = s), subs.forEach((f) => f()));
  const fetchNow = () => {
    if (busy) return;
    busy = true;
    load()
      .then((data) => set({ data, error: null }))
      // A failed reload keeps what is on screen.
      .catch((e) => set({ data: state.data, error: e instanceof Error ? e.message : String(e) }))
      .finally(() => (busy = false));
  };
  return {
    reload: fetchNow,
    use(): Load<T> {
      const s = useSyncExternalStore(
        (f) => (subs.add(f), () => subs.delete(f)),
        () => state,
        () => state,
      );
      useEffect(() => {
        if (!state.data && !busy) fetchNow();
      }, []);
      return s;
    },
  };
}

async function getJson<T>(url: string): Promise<T> {
  const res = await apiFetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? res.statusText);
  return json as T;
}

const library = store(() => getJson<LibraryData>("/api/library?tutte=1").then(toLibrary));
export const useLibrary = library.use;

/** This week (Monday–Sunday) and the next one: what MasCoach planned and what was ridden. */
export type Week = { from: string; to: string; today: string; cal: CalendarData };
const week = store(async () => {
  const today = todayIso();
  const from = weekStart(today);
  const to = addDays(from, 13);
  return { from, to, today, cal: await getJson<CalendarData>(`/api/calendar?from=${from}&to=${to}`) } satisfies Week;
});
export const useWeek = week.use;
export const reloadWeek = week.reload;

export function reloadAll() {
  library.reload();
  week.reload();
}

/** The last weeks of rides, for the history. */
export function useRecentRides(days = 42) {
  const [state, setState] = useState<Load<CalendarData>>({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    const today = todayIso();
    getJson<CalendarData>(`/api/calendar?from=${addDays(today, -days)}&to=${today}`)
      .then((data) => alive && setState({ data, error: null }))
      .catch((e) => alive && setState({ data: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [days]);
  return state;
}

// ── Favourites (on this device) ─────────────────────────────────────────────────────────────────────

const FAV_KEY = "mascoach-rulli-fav";
const favSubs = new Set<() => void>();
let favRaw: string | null = null;
let favSet = new Set<number>();
function readFav(): Set<number> {
  const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(FAV_KEY);
  if (raw !== favRaw) {
    favRaw = raw;
    try {
      const list = JSON.parse(raw ?? "[]");
      favSet = new Set(Array.isArray(list) ? list.filter((x) => typeof x === "number") : []);
    } catch {
      favSet = new Set();
    }
  }
  return favSet;
}
export function useFavourites(): Set<number> {
  return useSyncExternalStore(
    (f) => (favSubs.add(f), () => favSubs.delete(f)),
    readFav,
    () => favSet,
  );
}
export function toggleFavourite(id: number) {
  const next = new Set(readFav());
  if (next.has(id)) next.delete(id);
  else next.add(id);
  localStorage.setItem(FAV_KEY, JSON.stringify([...next]));
  favSubs.forEach((f) => f());
}

/** Duration filter of a category. */
export const DURATIONS: { label: string; test: (m: number) => boolean }[] = [
  { label: "Ogni durata", test: () => true },
  { label: "fino a 45'", test: (m) => m <= 45 },
  { label: "45-75'", test: (m) => m > 45 && m <= 75 },
  { label: "75-105'", test: (m) => m > 75 && m <= 105 },
  { label: "oltre 105'", test: (m) => m > 105 },
];

/** Search over names, folders and descriptions: every word must be there. */
export function search(items: Item[], q: string): Item[] {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((it) => words.every((w) => it.key.includes(w)));
}
