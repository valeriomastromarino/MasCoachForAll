// The season setup asked on the first planning screen, kept on this device (like the athlete sheet).
import type { SeasonSetup } from "./season";

const KEY = "mascoach-season";
/** The season cancelled last: the next one starts from its answers and its phases, and it can be put back (25 December 2026). */
const LAST_KEY = "mascoach-season-last";
export const SEASON_EVENT = "mascoach-season";

function read(key = KEY): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const seasonSnapshot = (): string => read() ?? "";

export const loadSeason = (): SeasonSetup | null => parse(read());
export const loadLastSeason = (): SeasonSetup | null => parse(read(LAST_KEY));

function parse(raw: string | null): SeasonSetup | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SeasonSetup;
    return typeof s?.start === "string" && typeof s.horizonWeeks === "number" ? s : null;
  } catch {
    return null;
  }
}

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SEASON_EVENT));
}

export function saveSeason(setup: SeasonSetup) {
  try {
    localStorage.setItem(KEY, JSON.stringify(setup));
  } catch {
    // Storage blocked: the plan is asked again next time.
  }
  notify();
}

export function saveLastSeason(setup: SeasonSetup) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(setup));
  } catch {
    // Storage blocked: the next season just starts without it.
  }
}

/** Cancels the season and keeps it aside: until 25 December 2026 one tap lost it for good. */
export function clearSeason() {
  const last = loadSeason();
  if (last) saveLastSeason(last);
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
  notify();
}
