// Intervals.icu client. In the Next.js app it runs on the server (key from .env.local, never sent to the
// browser); in the single-file build it runs in the browser with the key saved there (see credentials.ts).
import { addDays, todayIso } from "../dates";
import { invalidate } from "./cache";
import { apiKey, athleteId } from "./credentials";
import type { RawRideDetail, RawStream } from "../ride";
import type {
  IcuActivity,
  IcuAthlete,
  IcuEvent,
  IcuFolder,
  IcuLibraryWorkout,
  IcuPowerCurve,
  IcuSportSettings,
  IcuWellness,
  RawData,
} from "./types";

const BASE = "https://intervals.icu/api/v1";
const TIMEOUT_MS = 20_000;

export function intervalsConfigured(): boolean {
  return Boolean(apiKey());
}

/**
 * What a refused request means, in words the athlete can act on, with the code at the end for whoever has to look into it
 * (rules of A, 19 November 2026: the pages showed «Intervals.icu 401 su /athlete/…: {"status":401…}»). `body` is the
 * reply of Intervals.icu: kept only where it says what was wrong with the request itself (400, 409, 422).
 */
export function icuErrorText(status: number, body = ""): string {
  const code = `(errore ${status})`;
  const said = body.replace(/\s+/g, " ").trim().slice(0, 160);
  if (status === 401) return `Intervals.icu non accetta la chiave API: controlla che sia giusta ${code}.`;
  if (status === 403) return `Intervals.icu non dà il permesso per questa richiesta: controlla la chiave API e l'ID atleta ${code}.`;
  if (status === 404) return `Intervals.icu non trova quello che ho chiesto: forse è stato cancellato o spostato ${code}.`;
  if (status === 429) return `Intervals.icu sta ricevendo troppe richieste: riprova tra un minuto ${code}.`;
  if (status >= 500) return `Intervals.icu ha un problema in questo momento: riprova tra poco ${code}.`;
  if (status === 400 || status === 409 || status === 422) return `Intervals.icu ha rifiutato la richiesta${said ? `: ${said}` : ""} ${code}.`;
  return `Intervals.icu non ha accettato la richiesta ${code}.`;
}

/** fetch fails with a TypeError when there is no network or the address cannot be reached. */
const OFFLINE = "Non riesco a raggiungere Intervals.icu: controlla la connessione e riprova.";

async function icu<T>(
  path: string,
  params: Record<string, string> = {},
  write?: { method: "POST" | "PUT" | "DELETE"; body?: unknown },
): Promise<T> {
  try {
    const result = await icuRequest<T>(path, params, write);
    // Any change on Intervals.icu makes the remembered calendar reads stale.
    if (write) invalidate("calendar:");
    return result;
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") {
      throw new Error("Intervals.icu non ha risposto in tempo. Di solito basta riprovare.");
    }
    if (e instanceof TypeError) throw new Error(OFFLINE);
    throw e;
  }
}

async function icuRequest<T>(
  path: string,
  params: Record<string, string>,
  write?: { method: "POST" | "PUT" | "DELETE"; body?: unknown },
): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // btoa works both in Node and in the browser (the key is plain ASCII).
  const auth = btoa(`API_KEY:${apiKey()}`);
  const res = await fetch(url, {
    // Never wait forever on Intervals.icu: the pages show a clear message and a retry instead.
    signal: AbortSignal.timeout(TIMEOUT_MS),
    method: write?.method ?? "GET",
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
      ...(write?.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: write?.body !== undefined ? JSON.stringify(write.body) : undefined,
  });
  if (!res.ok) throw new Error(icuErrorText(res.status, await res.text().catch(() => "")));
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export async function fetchActivities(oldest: string, newest: string): Promise<IcuActivity[]> {
  return icu<IcuActivity[]>(`/athlete/${athleteId()}/activities`, { oldest, newest });
}

const RIDE_STREAMS = "time,watts,heartrate,cadence,altitude,distance,latlng,dfa_a1";

export async function fetchRide(activityId: string): Promise<{ raw: RawRideDetail; streams: RawStream[] }> {
  const id = encodeURIComponent(activityId);
  const [raw, streams] = await Promise.all([
    icu<RawRideDetail>(`/activity/${id}`, { intervals: "true" }),
    icu<RawStream[]>(`/activity/${id}/streams.json`, { types: RIDE_STREAMS }),
  ]);
  return { raw, streams };
}

export async function fetchIntervals(historyDays: number): Promise<RawData> {
  const today = todayIso();
  const oldest = addDays(today, -historyDays);
  const id = athleteId();
  const monthStart = today.slice(0, 8) + "01";
  const prevEnd = addDays(monthStart, -1);
  const prevStart = prevEnd.slice(0, 8) + "01";

  // 84 days ≈ the window most coaches use for a current power profile; "r.from.to" is a date range.
  const wanted = {
    now: "84d",
    month: `r.${monthStart}.${today}`,
    prev: `r.${prevStart}.${prevEnd}`,
    yearAgo: `r.${addDays(today, -365 - 83)}.${addDays(today, -365)}`,
  };
  const [athlete, wellness, activities, events, curves] = await Promise.all([
    icu<IcuAthlete>(`/athlete/${id}`),
    icu<IcuWellness[]>(`/athlete/${id}/wellness`, { oldest, newest: today }),
    icu<IcuActivity[]>(`/athlete/${id}/activities`, { oldest: addDays(today, -365), newest: today }),
    icu<IcuEvent[]>(`/athlete/${id}/events`, { oldest: addDays(today, -7 * 9), newest: addDays(today, 14) }).catch(() => []),
    icu<{ list?: IcuPowerCurve[] }>(`/athlete/${id}/power-curves.json`, { type: "Ride", curves: Object.values(wanted).join(",") }).catch(() => ({ list: [] })),
  ]);
  // Intervals leaves out a curve with no rides in it (the month on its first day): the others move up a place,
  // so each one is looked up by its id. Until 1 December 2026 they were read by position, and on the first of the
  // month last month's records showed as this month's.
  const curve = (key: string) => curves.list?.find((c) => c.id === key) ?? null;

  return {
    source: "intervals",
    today,
    athlete,
    wellness,
    activities,
    events,
    powerCurve: curve(wanted.now),
    monthCurves: { current: curve(wanted.month), previous: curve(wanted.prev) },
    yearAgoCurve: curve(wanted.yearAgo),
  };
}

/** Everything the long-term history needs: activities, wellness and best powers per calendar year. */
export async function fetchHistory(from: string, today: string): Promise<{
  activities: IcuActivity[];
  wellness: IcuWellness[];
  yearCurves: Record<string, IcuPowerCurve | null>;
}> {
  const id = athleteId();
  const years: string[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(today.slice(0, 4)); y++) years.push(String(y));
  const [activities, wellness, curves] = await Promise.all([
    icu<IcuActivity[]>(`/athlete/${id}/activities`, { oldest: from, newest: today }),
    icu<IcuWellness[]>(`/athlete/${id}/wellness`, { oldest: from, newest: today }),
    icu<{ list?: IcuPowerCurve[] }>(`/athlete/${id}/power-curves.json`, {
      type: "Ride",
      curves: years.map((y) => `r.${y}-01-01.${y}-12-31`).join(","),
    }).catch(() => ({ list: [] })),
  ]);
  // By id, not position: Intervals leaves out the curve of a year with no rides.
  return { activities, wellness, yearCurves: Object.fromEntries(years.map((y) => [y, curves.list?.find((c) => c.id === `r.${y}-01-01.${y}-12-31`) ?? null])) };
}

// ── Calendar: read and write ────────────────────────────────────────────────────────────────────────

export async function fetchEvents(oldest: string, newest: string): Promise<IcuEvent[]> {
  return icu<IcuEvent[]>(`/athlete/${athleteId()}/events`, { oldest, newest });
}

export async function fetchLibrary(): Promise<{ workouts: IcuLibraryWorkout[]; folders: IcuFolder[] }> {
  const id = athleteId();
  const [workouts, folders] = await Promise.all([
    icu<IcuLibraryWorkout[]>(`/athlete/${id}/workouts`),
    icu<IcuFolder[]>(`/athlete/${id}/folders`),
  ]);
  return { workouts, folders };
}

/** Fields of an activity the calendar lets you change. */
export type ActivityPatch = { name?: string; type?: string; description?: string; icu_rpe?: number; carbs_ingested?: number };

export async function updateActivity(activityId: string, patch: ActivityPatch): Promise<void> {
  await icu(`/activity/${encodeURIComponent(activityId)}`, {}, { method: "PUT", body: patch });
}

export async function createEvent(event: Omit<IcuEvent, "id">): Promise<IcuEvent> {
  return icu<IcuEvent>(`/athlete/${athleteId()}/events`, {}, { method: "POST", body: event });
}

/** An activity without a file (a gym session, 7 December 2026): Intervals.icu builds it from the fields. */
export type ManualActivity = {
  type: string;
  name: string;
  start_date_local: string;
  moving_time: number;
  elapsed_time: number;
  description: string;
  external_id: string;
  icu_rpe?: number;
  paired_event_id?: number;
  kg_lifted?: number;
};

export async function createManualActivity(a: ManualActivity): Promise<{ id?: string | number } | null> {
  return icu<{ id?: string | number } | null>(`/athlete/${athleteId()}/activities/manual`, {}, { method: "POST", body: a });
}

export async function fetchEvent(eventId: string): Promise<IcuEvent> {
  return icu<IcuEvent>(`/athlete/${athleteId()}/events/${encodeURIComponent(eventId)}`);
}

/** Changes some fields of a planned event; a new description makes Intervals.icu re-read the workout steps. */
export async function updateEvent(eventId: string, patch: Partial<Omit<IcuEvent, "id">>): Promise<IcuEvent> {
  return icu<IcuEvent>(`/athlete/${athleteId()}/events/${encodeURIComponent(eventId)}`, {}, { method: "PUT", body: patch });
}

/**
 * New FTP of the cycling settings (road and trainer), after a guided test the athlete chose to keep. `Ride` names the
 * settings of every bike type (Ride, VirtualRide, Gravel…): GET /sport-settings/Ride reads the same one (checked 1 December 2026).
 */
export async function updateRideFtp(ftp: number, indoorFtp: number): Promise<IcuSportSettings> {
  return icu<IcuSportSettings>(`/athlete/${athleteId()}/sport-settings/Ride`, {}, { method: "PUT", body: { ftp, indoor_ftp: indoorFtp } });
}

/** One activity with every field Intervals.icu has on it (W′, joules, carbohydrate…). */
export async function fetchActivity(activityId: string): Promise<IcuActivity> {
  return icu<IcuActivity>(`/activity/${encodeURIComponent(activityId)}`);
}

/** Selected streams of an activity, by type (e.g. "w_bal,watts"). */
export async function fetchStreams(activityId: string, types: string): Promise<RawStream[]> {
  return icu<RawStream[]>(`/activity/${encodeURIComponent(activityId)}/streams.json`, { types });
}

/** Saves a workout in the library, in the folder with this name (created the first time). */
export async function saveLibraryWorkout(
  folderName: string,
  workout: Omit<IcuLibraryWorkout, "id" | "folder_id"> & { tags?: string[] },
): Promise<{ workout: IcuLibraryWorkout; folder: string }> {
  const id = athleteId();
  const folders = await icu<IcuFolder[]>(`/athlete/${id}/folders`);
  let folder = folders.find((f) => f.type !== "PLAN" && f.name === folderName);
  if (!folder) folder = await icu<IcuFolder>(`/athlete/${id}/folders`, {}, { method: "POST", body: { name: folderName, type: "FOLDER" } });
  const saved = await icu<IcuLibraryWorkout>(`/athlete/${id}/workouts`, {}, { method: "POST", body: { ...workout, folder_id: folder.id } });
  return { workout: saved, folder: folder.name ?? folderName };
}

export async function deleteLibraryWorkout(workoutId: number): Promise<void> {
  await icu(`/athlete/${athleteId()}/workouts/${workoutId}`, {}, { method: "DELETE" });
}

export async function moveEvent(eventId: string, date: string): Promise<void> {
  await icu(`/athlete/${athleteId()}/events/${encodeURIComponent(eventId)}`, {}, {
    method: "PUT",
    body: { start_date_local: `${date}T00:00:00` },
  });
}

export async function deleteEvent(eventId: string): Promise<void> {
  await icu(`/athlete/${athleteId()}/events/${encodeURIComponent(eventId)}`, {}, { method: "DELETE" });
}

// ── Trainer player ──────────────────────────────────────────────────────────────────────────────────

/**
 * A planned workout with its targets resolved in watts. Only the list endpoint resolves them (resolve=true),
 * so read the event first for its day, then that day's events.
 */
export async function fetchResolvedWorkout(eventId: string): Promise<IcuEvent> {
  const event = await fetchEvent(eventId);
  const day = event.start_date_local.slice(0, 10);
  const list = await icu<IcuEvent[]>(`/athlete/${athleteId()}/events`, { oldest: day, newest: day, resolve: "true" }).catch(() => []);
  return list.find((e) => String(e.id) === String(eventId)) ?? event;
}

export async function fetchAthlete(): Promise<IcuAthlete> {
  return icu<IcuAthlete>(`/athlete/${athleteId()}`);
}

/** Uploads a FIT file as a new activity, paired with the planned workout. Returns the new activity id. */
export async function uploadActivity(
  file: Uint8Array,
  opts: { name: string; externalId: string; pairedEventId: string | null },
): Promise<string | null> {
  const url = new URL(`${BASE}/athlete/${athleteId()}/activities`);
  url.searchParams.set("name", opts.name);
  url.searchParams.set("external_id", opts.externalId);
  url.searchParams.set("device_name", "MasCoach");
  if (opts.pairedEventId) url.searchParams.set("paired_event_id", opts.pairedEventId);
  const form = new FormData();
  form.append("file", new Blob([file as BlobPart], { type: "application/octet-stream" }), `${opts.externalId}.fit`);
  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Basic ${btoa(`API_KEY:${apiKey()}`)}`, Accept: "application/json" },
    body: form,
  }).catch((e: unknown) => {
    // The session stays on the device and is sent again later: say why in words.
    if (e instanceof DOMException && e.name === "TimeoutError") throw new Error("Intervals.icu non ha risposto in tempo: riprovo più tardi.");
    if (e instanceof TypeError) throw new Error(OFFLINE);
    throw e;
  });
  if (!res.ok) throw new Error(`Caricamento non riuscito. ${icuErrorText(res.status, await res.text().catch(() => ""))}`);
  invalidate("calendar:");
  const created = (await res.json().catch(() => [])) as { id?: string }[];
  return created[0]?.id ?? null;
}

/** Power stream only, for the durability analysis of long rides. */
export async function fetchWatts(activityId: string): Promise<(number | null)[]> {
  const streams = await icu<RawStream[]>(`/activity/${encodeURIComponent(activityId)}/streams.json`, { types: "watts" });
  return streams.find((s) => s.type === "watts")?.data ?? [];
}
