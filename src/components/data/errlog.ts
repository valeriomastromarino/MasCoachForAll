"use client";

// The error log on this device (lib/errlog.ts has the rules): `logError` from anywhere, `useErrLog` for the Diagnostica card.
// With «Copia su Intervals» on (the default) the log is sent to its note 20 s after it changes, at most every 2 minutes.
import { useSyncExternalStore } from "react";
import { addEntry, type ErrEntry, type ErrLevel, ERRLOG_MAX, isErrEntry, type LogMeta, resolveArea, shortStack } from "@/lib/errlog";
import { isApp } from "@/lib/native";
import { apiFetch } from "./transport";

const KEY = "mascoach-errlog";
const CLOUD_KEY = "mascoach-errlog-cloud";
const SEND_AFTER_MS = 20_000;
const MIN_GAP_MS = 120_000;

let entries: ErrEntry[] | null = null;
const listeners = new Set<() => void>();
const EMPTY: ErrEntry[] = [];

function read(): ErrEntry[] {
  if (entries) return entries;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[];
    entries = Array.isArray(raw) ? raw.filter(isErrEntry).slice(0, ERRLOG_MAX) : [];
  } catch {
    entries = [];
  }
  return entries;
}

function write(next: ErrEntry[]) {
  entries = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Full storage: the log is the first thing to give up.
  }
  listeners.forEach((l) => l());
  scheduleSend();
}

const here = () => (typeof location === "undefined" ? undefined : location.pathname + (location.hash.startsWith("#/") ? location.hash : ""));

/** Writes one event in the log. Never throws: the log must not become a new error. */
export function logError(area: string, message: string, opts: { level?: ErrLevel; detail?: string; error?: unknown } = {}): void {
  try {
    if (typeof window === "undefined") return;
    const err = opts.error instanceof Error ? opts.error : null;
    const detail = opts.detail ?? (err ? shortStack(err.stack) ?? `${err.name}: ${err.message}` : opts.error !== undefined ? String(opts.error) : undefined);
    write(addEntry(read(), { at: new Date().toISOString(), area, level: opts.level ?? "errore", message, detail, path: here() }));
  } catch {
    // ignore
  }
}

/** The problem of an area went away (Strava sent at the second try…). */
export function logResolved(area: string, note: string): void {
  try {
    const list = read();
    const next = resolveArea(list, area, new Date().toISOString(), note);
    if (next !== list) write(next);
  } catch {
    // ignore
  }
}

export function clearLog(): void {
  write([]);
}

export function useErrLog(): ErrEntry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
}

// ── Copy on Intervals ────────────────────────────────────────────────────────────────────────────

export function cloudCopyOn(): boolean {
  try {
    return localStorage.getItem(CLOUD_KEY) !== "0";
  } catch {
    return false;
  }
}

export function setCloudCopy(on: boolean): void {
  localStorage.setItem(CLOUD_KEY, on ? "1" : "0");
  if (on) scheduleSend(0);
}

let timer: ReturnType<typeof setTimeout> | undefined;
let lastSent = 0;

function scheduleSend(after = SEND_AFTER_MS) {
  if (typeof window === "undefined" || !cloudCopyOn()) return;
  clearTimeout(timer);
  const wait = Math.max(after, lastSent + MIN_GAP_MS - Date.now());
  timer = setTimeout(() => void sendNow(), wait);
}

/** Sends the whole log to its note. A failure is not logged (it would loop): it is simply tried at the next change. */
export async function sendNow(): Promise<boolean> {
  lastSent = Date.now();
  try {
    const meta: Omit<LogMeta, "savedAt"> = { version: await appVersion(), device: deviceName() };
    const res = await apiFetch("/api/errlog", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meta, entries: read() }) });
    return res.ok;
  } catch {
    return false;
  }
}

// ── Version and device ───────────────────────────────────────────────────────────────────────────

let version: string | null = null;

/** «1.0.20261201 (Android)» in the app, «sito» online, «file unico» for the downloaded page. */
export async function appVersion(): Promise<string> {
  if (version) return version;
  if (isApp()) {
    try {
      const { App } = await import("@capacitor/app");
      const info = await App.getInfo();
      version = `${info.version} (${info.build})`;
    } catch {
      version = "app";
    }
  } else version = location.protocol === "file:" ? "file unico" : "sito";
  return version;
}

export function deviceName(): string {
  if (typeof navigator === "undefined") return "?";
  const ua = navigator.userAgent;
  const android = ua.match(/Android [\d.]+/)?.[0];
  if (android) return android;
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac OS X/.test(ua)) return "Mac";
  if (/iPhone|iPad/.test(ua)) return "iOS";
  return "browser";
}

// ── Errors nobody caught ─────────────────────────────────────────────────────────────────────────

/** Noise of the browser itself, not of the app. */
const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/i, /AbortError/i, /The user aborted a request/i, /NotAllowedError.*vibrate/i];

let installed = false;

/** Window errors and promises nobody waited for go to the log as «Pagina» (once per app start). */
export function installErrorCapture(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => {
    const msg = e.message || String(e.error ?? "");
    if (IGNORED.some((r) => r.test(msg))) return;
    logError("Pagina", "Errore nel codice della pagina", { error: e.error ?? msg });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    const msg = r instanceof Error ? `${r.name}: ${r.message}` : String(r);
    if (IGNORED.some((x) => x.test(msg))) return;
    logError("Pagina", "Un'operazione è fallita senza avviso", { error: r });
  });
}
