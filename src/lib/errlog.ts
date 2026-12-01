// The app's error log (1 December 2026, «Registro errori» of docs/anteprime-novita-2026-12-01.html).
// What went wrong on the phone (Intervals not answering, the trainer refusing a command, a page that broke…) stays on the
// device and, if the athlete leaves it on, a copy goes to a note on Intervals.icu, so a coding session can read it.
// Never in it: keys, passwords, tokens, the position, the chat. Pure functions: the store is in components/data/errlog.ts.

export type ErrLevel = "errore" | "avviso" | "risolto";

export type ErrEntry = {
  /** ISO time of the last time it happened. */
  at: string;
  /** Where: «Pagina», «Rulli», «Strava», «Intervals», «Player»… */
  area: string;
  level: ErrLevel;
  /** One line in Italian, already cleaned. */
  message: string;
  /** Technical detail (first lines of the stack, the address asked), already cleaned. */
  detail?: string;
  /** The page open at the time. */
  path?: string;
  /** The same message again within an hour adds to this instead of a new line. */
  count: number;
};

export const ERRLOG_MAX = 200;
/** The same error within this time counts as one. */
const SAME_MS = 60 * 60 * 1000;
const MAX_MESSAGE = 240;
const MAX_DETAIL = 600;

export const ERRLOG_NOTE = { date: "2000-01-04", externalId: "mascoach-errlog", name: "MasCoach: registro errori (si può cancellare)" } as const;
const JSON_MARK = "---MASCOACH-ERRLOG---";

/**
 * Takes out anything private: query strings (keys, coordinates), «Bearer …», «password=…», long tokens, e-mail addresses
 * and coordinates. Better to lose a detail than to keep a secret.
 */
export function sanitize(text: string, max = MAX_DETAIL): string {
  let s = String(text ?? "");
  s = s.replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/gi, "$1?…");
  s = s.replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 …");
  s = s.replace(/\b(password|passwd|pwd|token|secret|key|api[_-]?key|authorization|client_secret|refresh_token|access_token)\b(\s*["']?\s*[:=]\s*["']?)[^\s,"'&}]+/gi, "$1$2…");
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "…@…");
  s = s.replace(/\b[A-Za-z0-9_-]{24,}\b/g, "…");
  s = s.replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, "…,…");
  s = s.replace(/\s+\n/g, "\n").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** Adds one event at the top (newest first), merging it with the same one of the last hour. */
export function addEntry(list: ErrEntry[], e: Omit<ErrEntry, "count" | "message" | "detail"> & { message: string; detail?: string }): ErrEntry[] {
  const message = sanitize(e.message, MAX_MESSAGE);
  const detail = e.detail ? sanitize(e.detail) : undefined;
  const t = Date.parse(e.at);
  const i = list.findIndex((x) => x.area === e.area && x.message === message && x.level === e.level && Math.abs(t - Date.parse(x.at)) < SAME_MS);
  if (i >= 0) {
    const merged = { ...list[i], at: e.at, count: list[i].count + 1, detail: detail ?? list[i].detail, path: e.path ?? list[i].path };
    return [merged, ...list.slice(0, i), ...list.slice(i + 1)];
  }
  return [{ at: e.at, area: e.area, level: e.level, message, ...(detail ? { detail } : {}), ...(e.path ? { path: e.path } : {}), count: 1 }, ...list].slice(0, ERRLOG_MAX);
}

/** Marks the last open problem of an area as solved («Strava: riprovato, riuscito»). */
export function resolveArea(list: ErrEntry[], area: string, at: string, note: string): ErrEntry[] {
  const i = list.findIndex((x) => x.area === area && x.level !== "risolto");
  if (i < 0) return list;
  const fixed: ErrEntry = { ...list[i], level: "risolto", detail: sanitize([list[i].detail, `${at.slice(0, 16).replace("T", " ")} ${note}`].filter(Boolean).join(" · ")) };
  return [...list.slice(0, i), fixed, ...list.slice(i + 1)];
}

export function isErrEntry(x: unknown): x is ErrEntry {
  const e = x as ErrEntry;
  return !!e && typeof e === "object" && typeof e.at === "string" && typeof e.area === "string" && typeof e.message === "string" && ["errore", "avviso", "risolto"].includes(e.level) && typeof e.count === "number";
}

/** How many problems of the last `days` days are still open, by level. */
export function recentCount(list: ErrEntry[], now: string, days = 7): { errors: number; warnings: number } {
  const from = Date.parse(now) - days * 86400000;
  const recent = list.filter((e) => Date.parse(e.at) >= from);
  return { errors: recent.filter((e) => e.level === "errore").length, warnings: recent.filter((e) => e.level === "avviso").length };
}

export type LogMeta = { version: string; device: string; savedAt: string };

/** Plain text for a person (or a coding session) to read: newest first, one block per event. */
export function formatLog(list: ErrEntry[], meta: LogMeta): string {
  const head = `Registro errori di MasCoach · ${meta.version} · ${meta.device} · ${meta.savedAt.slice(0, 16).replace("T", " ")}`;
  if (!list.length) return `${head}\nNessun problema registrato.`;
  const lines = list.map((e) => {
    const when = e.at.slice(0, 16).replace("T", " ");
    const times = e.count > 1 ? ` (×${e.count})` : "";
    return [`[${e.level}] ${when} · ${e.area}${e.path ? ` · ${e.path}` : ""}${times}`, `  ${e.message}`, e.detail ? `  ${e.detail.replace(/\n/g, "\n  ")}` : ""].filter(Boolean).join("\n");
  });
  return [head, ...lines].join("\n\n");
}

/** The note on Intervals: the readable text, then the entries as JSON (read back by GET /api/errlog). */
export function encodeLog(list: ErrEntry[], meta: LogMeta): string {
  return `${formatLog(list, meta)}\n\n${JSON_MARK}\n${JSON.stringify({ meta, entries: list })}`;
}

export function decodeLog(description: string | null | undefined): { meta: LogMeta | null; entries: ErrEntry[] } {
  const i = description?.indexOf(JSON_MARK) ?? -1;
  if (!description || i < 0) return { meta: null, entries: [] };
  try {
    const j = JSON.parse(description.slice(i + JSON_MARK.length)) as { meta?: LogMeta; entries?: unknown[] };
    return { meta: j.meta ?? null, entries: (j.entries ?? []).filter(isErrEntry) };
  } catch {
    return { meta: null, entries: [] };
  }
}

/** First lines of a stack trace, without the long file addresses of the bundle. */
export function shortStack(stack: string | undefined, lines = 4): string | undefined {
  if (!stack) return undefined;
  return stack
    .split("\n")
    .slice(0, lines)
    .map((l) => l.trim().replace(/\(?(https?:\/\/|file:\/\/\/?)[^\s)]*\/([^/\s)]+)\)?/g, "($2)"))
    .join("\n");
}
