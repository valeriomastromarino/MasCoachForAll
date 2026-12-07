// What the gym keeps on the device: the session in progress (taken up again if the app closes), the kilos used last time,
// the calendar event a session was started from, and the videos the athlete filmed for the exercises without one.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { GymExercise } from "@/lib/gym/exercises";
import type { GymSession, LastLoads } from "@/lib/gym/session";
import { ON_SITE } from "../data/transport";

const SESSION_KEY = "mascoach-gym-session";
const LOADS_KEY = "mascoach-gym-loads";
const EVENT_KEY = "mascoach-gym-event";

function read<T>(storage: Storage | undefined, key: string): T | null {
  try {
    const raw = storage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
const local = () => (typeof window === "undefined" ? undefined : window.localStorage);
const perTab = () => (typeof window === "undefined" ? undefined : window.sessionStorage);

export const loadSession = (): GymSession | null => read<GymSession>(local(), SESSION_KEY);
export function saveSession(s: GymSession): void {
  try {
    local()?.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // Storage full or off: the session goes on in memory.
  }
}
export function clearSession(): void {
  local()?.removeItem(SESSION_KEY);
}

export const loadLoads = (): LastLoads => read<LastLoads>(local(), LOADS_KEY) ?? {};
export function saveLoads(l: LastLoads): void {
  try {
    local()?.setItem(LOADS_KEY, JSON.stringify(l));
  } catch {
    // Not remembered: next time the plan's kilos are proposed.
  }
}

/** The «Pesi» / Pilates event of today chosen on the Palestra page: the session started next is paired with it. */
export type GymEvent = { id: string; type: string; name: string };
export const setGymEvent = (e: GymEvent | null) => (e ? perTab()?.setItem(EVENT_KEY, JSON.stringify(e)) : perTab()?.removeItem(EVENT_KEY));
export function takeGymEvent(): GymEvent | null {
  const e = read<GymEvent>(perTab(), EVENT_KEY);
  perTab()?.removeItem(EVENT_KEY);
  return e;
}

// ── Videos ──────────────────────────────────────────────────────────────────────────────────────────

/** Bundled clips: in /public/gym on the site, next to index.html in the Android app. */
export const bundledVideoUrl = (file: string): string => `${ON_SITE ? "/" : "./"}gym/${file}`;

const DB_NAME = "mascoach-gym";
const STORE = "videos";

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => resolve(null);
    tx.onabort = () => resolve(null);
  });
}

// The pages showing videos follow the changes (a video added from the player appears on the Palestra page too).
let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useVideoVersion = () => useSyncExternalStore(subscribe, () => version, () => 0);

/** Biggest video kept on the phone: a short clip in a loop is enough (a minute of 4K would fill the storage). */
export const MAX_VIDEO_MB = 150;

export async function saveCustomVideo(exId: string, file: Blob): Promise<boolean> {
  const done = await run("readwrite", (s) => s.put(file, exId));
  changed();
  return done !== null;
}
export async function removeCustomVideo(exId: string): Promise<void> {
  await run("readwrite", (s) => s.delete(exId));
  changed();
}
export async function customVideoIds(): Promise<string[]> {
  return ((await run("readonly", (s) => s.getAllKeys())) ?? []).map(String);
}
async function customVideo(exId: string): Promise<Blob | null> {
  const v = await run("readonly", (s) => s.get(exId) as IDBRequest<Blob | undefined>);
  return v instanceof Blob ? v : null;
}

/** The video of an exercise: the athlete's own if there is one, otherwise the bundled clip, otherwise none. */
export function useExerciseVideo(ex: GymExercise): { src: string | null; mine: boolean; ready: boolean } {
  const v = useVideoVersion();
  const [state, setState] = useState<{ key: string; url: string | null }>({ key: "", url: null });
  const key = `${ex.id}|${v}`;
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    void customVideo(ex.id).then((blob) => {
      if (!alive) return;
      url = blob ? URL.createObjectURL(blob) : null;
      setState({ key, url });
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ex.id, key]);
  const ready = state.key === key;
  if (ready && state.url) return { src: state.url, mine: true, ready };
  return { src: ex.video ? bundledVideoUrl(ex.video) : null, mine: false, ready };
}
