// Everything behind /api/*, independent of where it runs: the Next.js routes call it on the server,
// the single-file build calls it straight from the browser (Intervals.icu allows cross-origin requests).
import { type ActivityRow, RIDE_TYPES, toActivityRow } from "../activities";
import { buildCalendar, buildLibrary, type CalendarData, eventFromLibrary, type LibraryFolder } from "../calendar";
import { buildDashboard, type DashboardData } from "../dashboard";
import { buildWidget } from "../widget";
import { addDays, todayIso } from "../dates";
import { demoData } from "../demo";
import { demoRide } from "../demoRide";
import { cached } from "../intervals/cache";
import {
  type ActivityPatch,
  createEvent,
  createManualActivity,
  deleteEvent,
  fetchActivities,
  fetchAthlete,
  fetchEvent,
  fetchEvents,
  fetchHistory,
  fetchIntervals,
  fetchLibrary,
  fetchResolvedWorkout,
  fetchRide,
  fetchWatts,
  intervalsConfigured,
  moveEvent,
  saveLibraryWorkout,
  updateActivity,
  updateEvent,
  updateRideFtp,
  uploadActivity,
} from "../intervals/client";
import { isTestId, testKindOf, testKindOfName, testWorkout } from "../player/fitnessTests";
import { decodeLog, encodeLog, ERRLOG_NOTE, isErrEntry, type LogMeta } from "../errlog";
import { CLOUD_NOTE, CLOUD_TEST, type CloudPayload, decodeCloud, encodeCloud, isCloudPayload } from "../profile/cloud";
import { DEMO_WORKOUT_ID, demoWorkout, indoorFtp, outdoorFtp, playerWorkout } from "../player/load";
import type { PlayerWorkout } from "../player/timeline";
import {
  combineDurability,
  DURABILITY_DURATIONS,
  DURABILITY_MARKS,
  type DurabilityMark,
  type RideDurability,
  rideDurability,
} from "../physio/durability";
import { buildHistory, type HistoryData } from "../history";
import { buildRide, type RideDetail } from "../ride";
import { type LifeEvent, lifeFrom } from "../training/life";

export type { CalendarData, HistoryData };
export type ActivitiesPage = { rows: ActivityRow[]; oldest: string; newest: string };
export type LibraryData = { folders: LibraryFolder[] };
export type DurabilityData = {
  windowDays: number;
  durations: number[];
  rides: { id: string; date: string; name: string; hours: number }[];
  marks: DurabilityMark[];
};

export type TrainerWorkoutData = { workout: PlayerWorkout };

export type ApiResult = { status: number; json: unknown };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ok = (json: unknown): ApiResult => ({ status: 200, json });
const fail = (status: number, error: string): ApiResult => ({ status, json: { error } });
const DEMO_ONLY = () => fail(400, "Non disponibile con i dati demo");
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ── Dashboard ───────────────────────────────────────────────────────────────────────────────────────

// HRV baseline needs ~60 days before the first displayed day, so fetch more than we show.
const DISPLAY_DAYS = 120;
const HISTORY_DAYS = DISPLAY_DAYS + 70;
const DASHBOARD_TTL_MS = 5 * 60 * 1000;
let dashboardCache: { at: number; data: DashboardData } | null = null;

async function dashboard(q: URLSearchParams): Promise<ApiResult> {
  if (q.get("demo") === "1" || !intervalsConfigured()) return ok(buildDashboard(demoData(HISTORY_DAYS), DISPLAY_DAYS));
  if (q.get("refresh") !== "1" && dashboardCache && Date.now() - dashboardCache.at < DASHBOARD_TTL_MS) return ok(dashboardCache.data);
  const data = buildDashboard(await fetchIntervals(HISTORY_DAYS), DISPLAY_DAYS);
  dashboardCache = { at: Date.now(), data };
  return ok(data);
}

// ── Home-screen widget ──────────────────────────────────────────────────────────────────────────────

/**
 * The summary the Android widget draws (lib/widget.ts) when it asks by itself, at 8:00 or with «Aggiorna»: today's verdict,
 * the numbers of the night and today's session with the rules of the Oggi card. The season and the athlete sheet live on
 * the phone: here they come from the copy the app keeps on Intervals.icu (the chat's «solo per oggi» requests do not).
 */
async function widget(): Promise<ApiResult> {
  const today = todayIso();
  const dash = await dashboard(new URLSearchParams());
  if (dash.status !== 200) return dash;
  const data = dash.json as DashboardData;
  // With the FTP the steps written in watts get their zone in the widget's profile too (without it they were all Z1).
  const ftp = data.athlete.ftp;
  const real = intervalsConfigured();
  const [cal, lib, copy] = await Promise.all([
    calendar(new URLSearchParams({ from: today, to: addDays(today, 7), ...(ftp ? { ftp: String(ftp) } : {}) })),
    library(new URLSearchParams()).catch(() => null),
    real ? cloud("GET", new URLSearchParams(), null).catch(() => null) : Promise.resolve(null),
  ]);
  if (cal.status !== 200) return cal;
  const payload = copy?.status === 200 ? (copy.json as { payload: CloudPayload | null }).payload : null;
  const setup = payload?.season ?? null;
  const lifeRes = real
    ? await life("GET", "", new URLSearchParams({ from: lifeFrom(today, setup?.start), to: addDays(today, 400) }), null).catch(() => null)
    : null;
  return ok(
    buildWidget({
      dash: data,
      library: lib?.status === 200 ? (lib.json as LibraryData).folders.flatMap((f) => f.workouts) : [],
      planned: (cal.json as CalendarData).workouts,
      setup,
      profile: payload?.profile ?? null,
      phenotype: payload?.phenotype ?? null,
      life: lifeRes?.status === 200 && Array.isArray(lifeRes.json) ? (lifeRes.json as LifeEvent[]) : [],
      from: "sito",
    }),
  );
}

// ── Archive ─────────────────────────────────────────────────────────────────────────────────────────

/** One page of the archive covers this many days, newest first. */
const PAGE_DAYS = 365;

async function activities(q: URLSearchParams): Promise<ApiResult> {
  const before = q.get("before");
  const newest = before && ISO_DATE.test(before) ? before : todayIso();
  const oldest = addDays(newest, -PAGE_DAYS + 1);
  const list =
    q.get("demo") === "1" || !intervalsConfigured()
      ? demoData(PAGE_DAYS).activities.filter((a) => a.start_date_local.slice(0, 10) <= newest)
      : // A year of activities is a heavy call for Intervals.icu: share it for 2 minutes.
        await cached(`activities:${oldest}:${newest}`, 120_000, () => fetchActivities(oldest, newest));
  const rows = list.map(toActivityRow).sort((a, b) => b.date.localeCompare(a.date));
  return ok({ rows, oldest, newest } satisfies ActivitiesPage);
}

// ── Ride detail ─────────────────────────────────────────────────────────────────────────────────────

// A past ride never changes, so keep a small in-memory cache.
const rideCache = new Map<string, RideDetail>();
const MAX_RIDES = 100;
const BIKE_TYPES = new Set(["Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "EBikeRide"]);

async function ride(id: string): Promise<ApiResult> {
  if (id.startsWith("demo-") || !intervalsConfigured()) {
    const { raw, streams } = demoRide(id);
    return ok(buildRide(raw, streams));
  }
  const hit = rideCache.get(id);
  if (hit) return ok(hit);
  const { raw, streams } = await fetchRide(id);
  const detail = buildRide(raw, streams);
  if (rideCache.size >= MAX_RIDES) rideCache.delete(rideCache.keys().next().value!);
  rideCache.set(id, detail);
  return ok(detail);
}

/** Name, bike type, description and RPE (1–10) of an activity, saved on Intervals.icu. */
async function patchRide(id: string, body: Record<string, unknown> | null): Promise<ApiResult> {
  if (id.startsWith("demo-") || !intervalsConfigured()) return DEMO_ONLY();
  if (!body) return fail(400, "Richiesta non valida");
  const patch: ActivityPatch = {};
  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim().slice(0, 200);
  if (typeof body.type === "string" && BIKE_TYPES.has(body.type)) patch.type = body.type;
  // Like the RPE, a null description is ignored by Intervals.icu: an empty string clears it.
  if (typeof body.description === "string" || body.description === null) patch.description = (body.description as string | null) ?? "";
  // Intervals.icu ignores null: 0 is how an RPE is cleared.
  if (body.rpe === null) patch.icu_rpe = 0;
  else if (typeof body.rpe === "number" && Number.isInteger(body.rpe) && body.rpe >= 1 && body.rpe <= 10) patch.icu_rpe = body.rpe;
  // Only what the athlete told us: the app never passes Intervals.icu's own estimate of carbohydrates.
  if (typeof body.carbs_ingested === "number" && Number.isInteger(body.carbs_ingested) && body.carbs_ingested >= 0 && body.carbs_ingested <= 1500) patch.carbs_ingested = body.carbs_ingested;
  if (!Object.keys(patch).length) return fail(400, "Niente da salvare");
  await updateActivity(id, patch);
  rideCache.delete(id);
  return ok({ ok: true });
}

// ── Calendar and library ────────────────────────────────────────────────────────────────────────────

const MAX_CALENDAR_DAYS = 70;

async function calendar(q: URLSearchParams): Promise<ApiResult> {
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  const ftp = Number(q.get("ftp")) || null;
  if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || from > to || addDays(from, MAX_CALENDAR_DAYS) < to) {
    return fail(400, "Intervallo di date non valido");
  }
  if (q.get("demo") === "1" || !intervalsConfigured()) {
    const demo = demoData(120);
    return ok(buildCalendar(demo.activities, demo.events, from, to, ftp));
  }
  const [acts, events] = await cached(`calendar:${from}:${to}`, 60_000, () =>
    Promise.all([fetchActivities(from, to), fetchEvents(from, to)]),
  );
  return ok(buildCalendar(acts, events, from, to, ftp) satisfies CalendarData);
}

/**
 * The copy of the athlete sheet and the season kept in Intervals.icu (lib/profile/cloud.ts): GET reads it, PUT writes it,
 * DELETE only removes the test note (?prova=1), never the real copy.
 */
async function cloud(method: string, q: URLSearchParams, body: unknown): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  const test = q.get("prova") === "1";
  const target = test ? CLOUD_TEST : CLOUD_NOTE;
  const events = await fetchEvents(target.date, addDays(target.date, 1));
  const found = events.find((e) => e.external_id === target.externalId) ?? null;
  if (method === "GET") return ok({ payload: decodeCloud(found?.description) });
  if (method === "PUT") {
    if (!isCloudPayload(body)) return fail(400, "Dati non validi");
    const description = encodeCloud(body as CloudPayload);
    if (found) await updateEvent(String(found.id), { name: target.name, description });
    else await createEvent({ category: "NOTE", start_date_local: `${target.date}T00:00:00`, name: target.name, description, external_id: target.externalId });
    return ok({ ok: true });
  }
  if (method === "DELETE") {
    if (!test) return fail(400, "Si può cancellare solo la nota di prova");
    if (found) await deleteEvent(String(found.id));
    return ok({ ok: true });
  }
  return fail(405, "Metodo non previsto");
}

/**
 * The copy of the app's error log on Intervals.icu (lib/errlog.ts): GET reads it, PUT replaces it. The app sends it only
 * when the athlete leaves «Copia su Intervals» on; entries are cleaned on the phone and cleaned again here.
 */
async function errlog(method: string, body: unknown): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  const events = await fetchEvents(ERRLOG_NOTE.date, addDays(ERRLOG_NOTE.date, 1));
  const found = events.find((e) => e.external_id === ERRLOG_NOTE.externalId) ?? null;
  if (method === "GET") return ok(decodeLog(found?.description));
  if (method === "PUT") {
    const b = (body ?? {}) as { meta?: Partial<LogMeta>; entries?: unknown[] };
    if (!Array.isArray(b.entries)) return fail(400, "Dati non validi");
    const entries = b.entries.filter(isErrEntry).slice(0, 200);
    const meta: LogMeta = { version: String(b.meta?.version ?? "?").slice(0, 40), device: String(b.meta?.device ?? "?").slice(0, 60), savedAt: new Date().toISOString() };
    const description = encodeLog(entries, meta);
    if (found) await updateEvent(String(found.id), { name: ERRLOG_NOTE.name, description });
    else await createEvent({ category: "NOTE", start_date_local: `${ERRLOG_NOTE.date}T00:00:00`, name: ERRLOG_NOTE.name, description, external_id: ERRLOG_NOTE.externalId });
    return ok({ ok: true, saved: entries.length });
  }
  return fail(405, "Metodo non previsto");
}

/**
 * After a guided test: the new FTP of the cycling settings, road and trainer. Only from the «Aggiorna la FTP» button of the
 * test result, within sane limits (60–600 W, road and trainer at most 40 W apart).
 */
async function athleteFtp(body: unknown): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  const b = (body ?? {}) as { ftp?: number; indoorFtp?: number };
  const ftp = Math.round(Number(b.ftp));
  const indoor = Math.round(Number(b.indoorFtp));
  const sane = (w: number) => Number.isFinite(w) && w >= 60 && w <= 600;
  if (!sane(ftp) || !sane(indoor) || Math.abs(ftp - indoor) > 40) return fail(400, "Valori di FTP non validi");
  const saved = await updateRideFtp(ftp, indoor);
  dashboardCache = null;
  return ok({ ftp: saved.ftp ?? ftp, indoorFtp: saved.indoor_ftp ?? indoor });
}

const LIFE_CATEGORIES = ["HOLIDAY", "SICK", "INJURED"];
/** What the chat may write and take back on its own: life events and races (a race is read from the calendar, not listed here). */
const WRITE_CATEGORIES = [...LIFE_CATEGORIES, "RACE_A", "RACE_B", "RACE_C"];
const LIFE_PREFIX = "mascoach-life-";

/**
 * Holidays, illness and injury on the Intervals.icu calendar: GET lists them for a period (one call), POST writes one,
 * PATCH ends one ("sto meglio"), DELETE takes back one the app wrote (and only those).
 */
async function life(method: string, id: string, q: URLSearchParams, body: unknown): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  const b = (body ?? {}) as { category?: string; from?: string; to?: string; name?: string };
  if (method === "GET") {
    const from = q.get("from") ?? "";
    const to = q.get("to") ?? "";
    if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || from > to || addDays(from, 800) < to) return fail(400, "Intervallo di date non valido");
    const events = await fetchEvents(from, to);
    const list = events
      .filter((e) => e.category && LIFE_CATEGORIES.includes(e.category))
      .map((e) => {
        const start = e.start_date_local.slice(0, 10);
        const end = e.end_date_local ? e.end_date_local.slice(0, 10) : null;
        // Intervals.icu ends a single-day event at midnight of the next day.
        return { id: String(e.id), category: e.category as string, from: start, to: end && end > addDays(start, 1) ? addDays(end, -1) : end && end > start ? start : start, name: e.name ?? undefined };
      });
    return ok(list);
  }
  if (method === "POST") {
    if (!b.category || !WRITE_CATEGORIES.includes(b.category) || !ISO_DATE.test(b.from ?? "") || !ISO_DATE.test(b.to ?? "") || b.from! > b.to!) return fail(400, "Richiesta non valida");
    const created = await createEvent({
      category: b.category,
      start_date_local: `${b.from}T00:00:00`,
      end_date_local: `${addDays(b.to!, 1)}T00:00:00`,
      name: (b.name ?? "").slice(0, 120) || (b.category === "HOLIDAY" ? "Ferie" : b.category === "SICK" ? "Malattia" : b.category.startsWith("RACE_") ? "Gara" : "Infortunio"),
      external_id: `${LIFE_PREFIX}${Date.now()}`,
    });
    return ok({ id: String(created?.id ?? "") });
  }
  if (!id) return fail(400, "Serve l'id dell'evento");
  const ev = await fetchEvent(id);
  if (!ev.category || !WRITE_CATEGORIES.includes(ev.category)) return fail(400, "Non è una malattia, un infortunio, una vacanza o una gara");
  if (method === "PATCH") {
    if (!LIFE_CATEGORIES.includes(ev.category)) return fail(400, "Non è una malattia, un infortunio o una vacanza");
    if (!ISO_DATE.test(b.to ?? "")) return fail(400, "Data non valida");
    // An end before the start would leave Intervals.icu with an event that ends before it begins.
    if (b.to! < ev.start_date_local.slice(0, 10)) return fail(400, "La fine è prima dell'inizio");
    await updateEvent(id, { end_date_local: `${addDays(b.to!, 1)}T00:00:00` });
    return ok({ ok: true });
  }
  if (method === "DELETE") {
    if (!ev.external_id?.startsWith(LIFE_PREFIX)) return fail(400, "Si possono togliere solo gli eventi scritti da MasCoach");
    await deleteEvent(id);
    return ok({ ok: true });
  }
  return fail(405, "Metodo non previsto");
}

/** Sessions the athlete adds by hand from the calendar: not on the bike, so they have no steps, only a type and a duration. */
const EXTRA_SESSIONS = { pesi: { type: "WeightTraining", name: "Pesi" }, pilates: { type: "Pilates", name: "Pilates" } } as const;

/**
 * Puts a workout from the Intervals.icu library on a day of the calendar (`indoor` = to be ridden on the trainer, so the
 * percentages follow the indoor FTP), or a session of weights or Pilates (`kind`, `mins`).
 */
/**
 * Intervals.icu reads the text of a workout written by the chat: if the minutes it reads are far from the ones the app
 * built, a line of the text was not understood and the athlete is told (19 November 2026).
 */
function readBack(e: { moving_time?: number | null } | null | undefined, secs: unknown): { warning?: string } {
  if (typeof secs !== "number" || !e?.moving_time) return {};
  if (Math.abs(e.moving_time - secs) <= Math.max(60, secs * 0.02)) return {};
  return { warning: `Intervals legge ${Math.round(e.moving_time / 60)} minuti invece di ${Math.round(secs / 60)}: controlla la seduta sul calendario.` };
}

/** A session built by the chat: its own name and text, written on the calendar (indoor: the trainer's FTP). */
async function addCustomWorkout(date: string | undefined, c: { name?: unknown; text?: unknown; indoor?: unknown; secs?: unknown }): Promise<ApiResult> {
  const name = typeof c.name === "string" ? c.name.trim().slice(0, 120) : "";
  const text = typeof c.text === "string" ? c.text.trim() : "";
  if (!name || !text || text.length > 6000 || !ISO_DATE.test(date ?? "") || date! < todayIso()) return fail(400, "Richiesta non valida");
  const created = await createEvent({ category: "WORKOUT", start_date_local: `${date}T00:00:00`, type: "Ride", name, description: text, indoor: c.indoor === true, external_id: `mascoach-app-${Date.now()}` });
  return ok({ id: String(created?.id ?? ""), ...readBack(created, c.secs) });
}

/** A planned workout rewritten by the chat (sprints or a block put inside it), or put back as it was with «annulla». */
async function rewriteWorkout(id: string, body: { name?: unknown; description?: unknown; secs?: unknown; indoor?: unknown }): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const description = typeof body.description === "string" ? body.description.trim() : null;
  if (!name || description === null || description.length > 6000) return fail(400, "Richiesta non valida");
  if (!(await isPlannedWorkout(id))) return fail(400, "Si modificano solo gli allenamenti");
  // «indoor» decides which FTP Intervals uses (the trainer one on the rollers): sent only when the chat changes it.
  const updated = await updateEvent(id, typeof body.indoor === "boolean" ? { name, description, indoor: body.indoor } : { name, description });
  return ok({ ok: true, ...readBack(updated, body.secs) });
}

/** A session built by the chat, saved in the library (folder «MasCoach Coach», like the coach's). */
async function saveWorkout(body: { name?: unknown; text?: unknown; indoor?: unknown } | null): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!name || !text || text.length > 6000) return fail(400, "Richiesta non valida");
  const { workout } = await saveLibraryWorkout("MasCoach Coach", { name, description: text, type: "Ride", indoor: body?.indoor === true, tags: ["MasCoach Coach", "Chat"] });
  return ok({ id: workout.id });
}

async function addWorkout(body: { workoutId?: number; date?: string; kind?: string; mins?: number; indoor?: boolean; custom?: Record<string, unknown> } | null): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  if (body?.custom && typeof body.custom === "object") return await addCustomWorkout(body.date, body.custom);
  if (body?.kind !== undefined) {
    const extra = EXTRA_SESSIONS[body.kind as keyof typeof EXTRA_SESSIONS];
    if (!extra || !ISO_DATE.test(body.date ?? "") || typeof body.mins !== "number" || !(body.mins >= 10 && body.mins <= 240)) return fail(400, "Richiesta non valida");
    const created = await createEvent({
      category: "WORKOUT",
      type: extra.type,
      name: extra.name,
      start_date_local: `${body.date}T00:00:00`,
      moving_time: Math.round(body.mins) * 60,
      external_id: `mascoach-app-${Date.now()}`,
    });
    return ok({ id: String(created?.id ?? "") });
  }
  if (!body || typeof body.workoutId !== "number" || !ISO_DATE.test(body.date ?? "")) return fail(400, "Richiesta non valida");
  const { workouts } = await fetchLibrary();
  const w = workouts.find((x) => x.id === body.workoutId);
  if (!w) return fail(404, "Allenamento non trovato nella libreria");
  const created = await createEvent(eventFromLibrary(w, body.date!, body.indoor === true));
  return ok({ id: String(created?.id ?? "") });
}

/** The calendar's buttons move and remove planned workouts only: never a note, a race, a holiday or the app's saved data. */
async function isPlannedWorkout(id: string): Promise<boolean> {
  return (await fetchEvent(id)).category === "WORKOUT";
}

async function moveWorkout(id: string, body: { date?: string } | null): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  if (!ISO_DATE.test(body?.date ?? "")) return fail(400, "Data non valida");
  if (!(await isPlannedWorkout(id))) return fail(400, "Si spostano solo gli allenamenti");
  await moveEvent(id, body!.date!);
  return ok({ ok: true });
}

async function removeWorkout(id: string): Promise<ApiResult> {
  if (!intervalsConfigured()) return DEMO_ONLY();
  if (!(await isPlannedWorkout(id))) return fail(400, "Si tolgono solo gli allenamenti");
  await deleteEvent(id);
  return ok({ ok: true });
}

const DEMO_LIBRARY: LibraryData = {
  folders: [
    {
      id: 1,
      name: "Workouts",
      workouts: [
        {
          id: 1,
          name: "Endurance Z2 · 1h30",
          type: "Ride",
          secs: 5400,
          tss: 60,
          description: "Riscaldamento\n- 10m Z1\n\nBlocco principale\n- 70m Z2\n\nDefaticamento\n- 10m Z1",
          blocks: [
            { secs: 600, zone: 1 },
            { secs: 4200, zone: 2 },
            { secs: 600, zone: 1 },
          ],
        },
      ],
    },
  ],
};

async function library(q: URLSearchParams): Promise<ApiResult> {
  if (!intervalsConfigured()) return ok(DEMO_LIBRARY);
  // Steps written in watts ("10m 280w") need the FTP to find their zone: without it they all looked like Z1, and a
  // threshold workout was classed as recovery. With no FTP in the request, the athlete's outdoor FTP is used.
  const asked = Number(q.get("ftp")) || null;
  const [{ workouts, folders }, athlete] = await Promise.all([fetchLibrary(), asked ? Promise.resolve(null) : fetchAthlete().catch(() => null)]);
  const ftp = asked ?? outdoorFtp(athlete);
  return ok({ folders: buildLibrary(workouts, folders, ftp) } satisfies LibraryData);
}

// ── Durability ──────────────────────────────────────────────────────────────────────────────────────

// Same window as the fresh power profile it is compared with.
const WINDOW_DAYS = 84;
// A ride must go past 2 h by at least the shortest effort to count.
const MIN_SECS = DURABILITY_MARKS[0] + DURABILITY_DURATIONS[0];
const DURABILITY_TTL_MS = 30 * 60 * 1000;
// Streams of past rides never change: keep each analysis as long as the app runs.
const perRide = new Map<string, RideDurability>();
let durabilityCache: { at: number; data: DurabilityData } | null = null;

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

function demoDurability(): DurabilityData {
  const curve = demoData(WINDOW_DAYS).powerCurve!;
  const at = (s: number) => curve.values![curve.secs.indexOf(s)] ?? curve.values![curve.values!.length - 1];
  return {
    windowDays: WINDOW_DAYS,
    durations: DURABILITY_DURATIONS,
    rides: [],
    marks: DURABILITY_MARKS.map((afterSecs, m) => ({
      afterSecs,
      rides: m === 0 ? 9 : 4,
      avgKj: m === 0 ? 1350 : 2050,
      watts: DURABILITY_DURATIONS.map((d) => Math.round(at(d) * (m === 0 ? 0.93 : 0.87))),
    })),
  };
}

async function durability(q: URLSearchParams): Promise<ApiResult> {
  if (q.get("demo") === "1" || !intervalsConfigured()) return ok(demoDurability());
  if (q.get("refresh") !== "1" && durabilityCache && Date.now() - durabilityCache.at < DURABILITY_TTL_MS) return ok(durabilityCache.data);
  const today = todayIso();
  const long = (await fetchActivities(addDays(today, -WINDOW_DAYS + 1), today)).filter(
    (a) => a.type && RIDE_TYPES.has(a.type) && (a.moving_time ?? 0) >= MIN_SECS && (a.icu_average_watts ?? 0) > 0,
  );
  // Intervals.icu serves one athlete's requests largely one after another: keep the queue short.
  const analyses = await mapLimit(long, 2, async (a) => {
    if (!perRide.has(a.id)) perRide.set(a.id, rideDurability(await fetchWatts(a.id)));
    return perRide.get(a.id)!;
  });
  const data: DurabilityData = {
    windowDays: WINDOW_DAYS,
    durations: DURABILITY_DURATIONS,
    rides: long.map((a) => ({ id: a.id, date: a.start_date_local.slice(0, 10), name: a.name ?? "Uscita", hours: (a.moving_time ?? 0) / 3600 })),
    marks: combineDurability(analyses),
  };
  durabilityCache = { at: Date.now(), data };
  return ok(data);
}

// ── Long-term history (coach) ────────────────────────────────────────────────────────────────────────

const MAX_HISTORY_YEARS = 4;

async function history(q: URLSearchParams): Promise<ApiResult> {
  const years = Math.min(MAX_HISTORY_YEARS, Math.max(1, Math.round(Number(q.get("years")) || MAX_HISTORY_YEARS)));
  const today = todayIso();
  const from = addDays(today, -Math.round(years * 365.25) + 1);
  if (q.get("demo") === "1" || !intervalsConfigured()) {
    const demo = demoData(Math.round(years * 365.25));
    return ok(buildHistory({ from, today, activities: demo.activities, wellness: demo.wellness, yearCurves: {} }));
  }
  // Four years of activities is a heavy read for Intervals.icu: share it for 30 minutes.
  const raw = await cached(`history:${from}`, 30 * 60_000, () => fetchHistory(from, today));
  return ok(buildHistory({ from, today, ...raw }) satisfies HistoryData);
}

// ── Trainer player ──────────────────────────────────────────────────────────────────────────────────

async function trainerWorkout(id: string): Promise<ApiResult> {
  const today = todayIso();
  // Guided FTP tests (lib/player/fitnessTests.ts): built in, like the trainer trial; with demo data too.
  const kind = testKindOf(id);
  if (kind) {
    const ftp = intervalsConfigured() ? indoorFtp(await fetchAthlete().catch(() => null)) : indoorFtp(demoData(1).athlete);
    return ok({ workout: testWorkout(kind, ftp, today) } satisfies TrainerWorkoutData);
  }
  if (id === DEMO_WORKOUT_ID || !intervalsConfigured()) {
    const ftp = intervalsConfigured() ? indoorFtp(await fetchAthlete().catch(() => null)) : indoorFtp(demoData(1).athlete);
    return ok({ workout: demoWorkout(ftp, today) } satisfies TrainerWorkoutData);
  }
  const [event, athlete] = await Promise.all([fetchResolvedWorkout(id), fetchAthlete().catch(() => null)]);
  // A test the app planned on the calendar runs with the built-in protocol (end of the ramp, resistance, result), paired with its event.
  const planned = testKindOfName(event.name);
  if (planned) return ok({ workout: testWorkout(planned, indoorFtp(athlete), event.start_date_local.slice(0, 10), String(event.id)) } satisfies TrainerWorkoutData);
  if (!event.workout_doc?.steps?.length) return fail(422, "Questo allenamento non ha passi strutturati su Intervals.icu");
  return ok({ workout: playerWorkout(event, indoorFtp(athlete)) } satisfies TrainerWorkoutData);
}

/** FIT file of a trainer session (base64), uploaded to Intervals.icu and paired with its planned workout. */
async function trainerUpload(body: { fit?: string; name?: string; externalId?: string; eventId?: string | null } | null): Promise<ApiResult> {
  if (!intervalsConfigured()) return fail(400, "Con i dati demo la seduta non si carica: scarica il file FIT");
  if (!body?.fit || !body.externalId) return fail(400, "Richiesta non valida");
  const bin = atob(body.fit);
  const file = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const pairedEventId = body.eventId && body.eventId !== DEMO_WORKOUT_ID && !isTestId(body.eventId) ? body.eventId : null;
  const id = await uploadActivity(file, { name: (body.name ?? "Rulli").slice(0, 200), externalId: body.externalId, pairedEventId });
  dashboardCache = null;
  return ok({ id });
}

/**
 * A gym session done with the gym player (7 December 2026): a manual activity on Intervals.icu with the sets in the text,
 * the effort felt (RPE) and, if it was started from the «Pesi» or Pilates event of the day, paired with it.
 */
async function gymSave(body: {
  type?: unknown;
  name?: unknown;
  start?: unknown;
  secs?: unknown;
  description?: unknown;
  rpe?: unknown;
  eventId?: unknown;
  externalId?: unknown;
  kg?: unknown;
} | null): Promise<ApiResult> {
  if (!intervalsConfigured()) return fail(400, "Con i dati demo la seduta non si salva su Intervals.icu");
  const type = body?.type === "Pilates" ? "Pilates" : "WeightTraining";
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const start = typeof body?.start === "string" ? body.start : "";
  const secs = typeof body?.secs === "number" ? Math.round(body.secs) : NaN;
  const externalId = typeof body?.externalId === "string" ? body.externalId : "";
  if (!name || description.length > 4000 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(start) || !(secs >= 60 && secs <= 6 * 3600) || !/^mascoach-gym-[\w-]{1,60}$/.test(externalId)) {
    return fail(400, "Richiesta non valida");
  }
  const rpe = typeof body?.rpe === "number" && Number.isInteger(body.rpe) && body.rpe >= 1 && body.rpe <= 10 ? body.rpe : undefined;
  const eventId = typeof body?.eventId === "string" && /^\d+$/.test(body.eventId) ? Number(body.eventId) : undefined;
  const kg = typeof body?.kg === "number" && body.kg > 0 && body.kg < 100_000 ? Math.round(body.kg) : undefined;
  const created = await createManualActivity({
    type,
    name,
    start_date_local: start,
    moving_time: secs,
    elapsed_time: secs,
    description,
    external_id: externalId,
    ...(rpe ? { icu_rpe: rpe } : {}),
    ...(eventId ? { paired_event_id: eventId } : {}),
    ...(kg ? { kg_lifted: kg } : {}),
  });
  dashboardCache = null;
  return ok({ id: String(created?.id ?? "") });
}

// ── Dispatch ────────────────────────────────────────────────────────────────────────────────────────

/** Forget everything remembered (used when the Intervals.icu key changes). */
export function resetApiCaches() {
  dashboardCache = null;
  durabilityCache = null;
  rideCache.clear();
  perRide.clear();
}

/** Runs one API call: `path` is e.g. "/api/calendar?from=…", `body` the parsed JSON of a write. */
export async function handleApi(method: string, path: string, body: unknown = null): Promise<ApiResult> {
  const url = new URL(path, "http://app.local");
  const p = url.pathname.replace(/\/+$/, "");
  const q = url.searchParams;
  const seg = (re: RegExp) => decodeURIComponent(p.match(re)?.[1] ?? "");
  try {
    if (method === "GET" && p === "/api/dashboard") return await dashboard(q);
    if (method === "GET" && p === "/api/widget") return await widget();
    if (method === "GET" && p === "/api/activities") return await activities(q);
    if (method === "GET" && p === "/api/calendar") return await calendar(q);
    if (method === "GET" && p === "/api/library") return await library(q);
    if (method === "POST" && p === "/api/library") return await saveWorkout(body as Parameters<typeof saveWorkout>[0]);
    if (method === "GET" && p === "/api/durability") return await durability(q);
    if (method === "GET" && p === "/api/history") return await history(q);
    if (p === "/api/cloud") return await cloud(method, q, body);
    if (p === "/api/errlog") return await errlog(method, body);
    if (method === "PUT" && p === "/api/athlete/ftp") return await athleteFtp(body);
    if (p === "/api/life" || p.startsWith("/api/life/")) return await life(method, seg(/^\/api\/life\/([^/]+)$/), q, body);
    if (p.startsWith("/api/activity/")) {
      const id = seg(/^\/api\/activity\/([^/]+)$/);
      if (method === "GET") return await ride(id);
      if (method === "PATCH") return await patchRide(id, body as Record<string, unknown> | null);
    }
    if (method === "GET" && p.startsWith("/api/rulli/workout/")) return await trainerWorkout(seg(/^\/api\/rulli\/workout\/([^/]+)$/));
    if (method === "POST" && p === "/api/rulli/upload") return await trainerUpload(body as Parameters<typeof trainerUpload>[0]);
    if (method === "POST" && p === "/api/gym/save") return await gymSave(body as Parameters<typeof gymSave>[0]);
    if (p === "/api/calendar/events" && method === "POST") return await addWorkout(body as Parameters<typeof addWorkout>[0]);
    if (p.startsWith("/api/calendar/events/")) {
      const id = seg(/^\/api\/calendar\/events\/([^/]+)$/);
      if (method === "PATCH") {
        const b = body as Record<string, unknown> | null;
        if (b && ("description" in b || "name" in b)) return await rewriteWorkout(id, b);
        return await moveWorkout(id, b as { date?: string } | null);
      }
      if (method === "DELETE") return await removeWorkout(id);
    }
    return fail(404, `Richiesta sconosciuta: ${method} ${p}`);
  } catch (e) {
    return fail(502, message(e));
  }
}
