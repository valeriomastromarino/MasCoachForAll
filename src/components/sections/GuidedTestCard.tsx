"use client";

// «Fai un test» at the top of the Test page (1 December 2026, «Test FTP guidato», step 1 of the preview): the three
// guided tests, a word on whether today suits a test, and either «Fallo adesso» (the player) or a day on the calendar.
import Link from "next/link";
import { useState } from "react";
import { addDays } from "@/lib/dates";
import {
  TEST_EVENT_NAMES,
  TEST_IDS,
  TEST_INFO,
  type TestKind,
  testIntervalsText,
  testWorkout,
} from "@/lib/player/fitnessTests";
import { logError } from "../data/errlog";
import { useDashboard } from "../data/remote";
import { refreshPlanned } from "../data/trainingData";
import { apiFetch } from "../data/transport";

const KINDS: TestKind[] = ["rampa", "20", "cp"];

function dayName(iso: string, today: string): string {
  if (iso === today) return "Oggi";
  if (iso === addDays(today, 1)) return "Domani";
  const s = new Date(iso + "T12:00:00").toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function GuidedTestCard() {
  const { data } = useDashboard();
  const [kind, setKind] = useState<TestKind>("rampa");
  // The day comes from the data (no clock read while the page is prerendered); tomorrow until the athlete picks one.
  const today = data?.today ?? "";
  const [picked, setDay] = useState("");
  const day = picked || (today ? addDays(today, 1) : "");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(
    "idle",
  );
  const [msg, setMsg] = useState("");

  // Today suits a test when the readiness is green and yesterday was not a hard day (IF ≥ 0,85).
  const level = data?.status.readiness.level ?? null;
  const yesterday = addDays(today, -1);
  const hardYesterday = (data?.activities ?? []).some(
    (a) => a.date.slice(0, 10) === yesterday && (a.IF ?? 0) >= 0.85,
  );
  const goodToday = level === "verde" && !hardYesterday;
  const advice = !data
    ? null
    : goodToday
      ? "Oggi sei verde e ieri non hai fatto lavori duri: è un buon giorno per un test."
      : level !== "verde"
        ? "Oggi non sei verde: un test darebbe un numero più basso del vero. Meglio un giorno verde, dopo un giorno facile."
        : "Ieri hai fatto un lavoro duro: meglio un giorno dopo un giorno facile.";
  const ftp = data?.athlete.indoorFtp ?? data?.athlete.ftp ?? null;

  const plan = async () => {
    if (!ftp) return;
    setState("busy");
    try {
      const w = testWorkout(kind, ftp, day);
      const res = await apiFetch("/api/calendar/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: day,
          custom: {
            name: TEST_EVENT_NAMES[kind],
            text: testIntervalsText(kind, ftp),
            indoor: true,
            secs: w.totalSecs,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      setState("done");
      setMsg(
        `${TEST_EVENT_NAMES[kind].replace(" (MasCoach)", "")} messo ${dayName(day, today).toLowerCase() === "oggi" ? "oggi" : `per ${dayName(day, today).toLowerCase()}`}: lo trovi in Piano e in Pedala.`,
      );
      refreshPlanned();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      logError("Intervals", "Il test non è stato messo nel calendario", {
        detail: m,
      });
      setState("error");
      setMsg(`Non l'ho messo nel calendario: ${m}`);
    }
  };

  return (
    <section className="card p-5" aria-labelledby="fai-un-test">
      <h2 id="fai-un-test" className="text-base font-semibold">
        Fai un test
      </h2>
      <p className="mt-0.5 text-[13px] text-muted">
        Il player ti guida passo per passo e alla fine calcola la FTP
        {ftp ? ` (oggi ${ftp} W sui rulli)` : ""}: la aggiorni su Intervals solo
        se vuoi.
      </p>
      <div className="mt-3 space-y-2" role="radiogroup" aria-label="Quale test">
        {KINDS.map((k) => {
          const info = TEST_INFO[k];
          const on = k === kind;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setKind(k)}
              className="press block w-full rounded-2xl border p-3 text-left"
              style={
                on
                  ? {
                      borderColor: "var(--accent-ink)",
                      background: "var(--accent-bg)",
                    }
                  : { borderColor: "var(--border)" }
              }
            >
              <span className="flex items-center gap-2">
                <b className="text-sm">{info.name}</b>
                {k === "rampa" && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      background: "var(--good-bg)",
                      color: "var(--good-ink)",
                    }}
                  >
                    consigliato
                  </span>
                )}
                <span className="ml-auto text-xs text-muted">
                  {info.minutes}
                </span>
              </span>
              <span className="mt-0.5 block text-[13px] text-muted">
                {info.what} Dà {info.gives}.
              </span>
            </button>
          );
        })}
      </div>
      {advice && (
        <p className="mt-3 flex items-start gap-2 text-[13px]">
          <span
            aria-hidden
            className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full"
            style={{ background: goodToday ? "var(--good)" : "var(--warning)" }}
          />
          <span>{advice}</span>
        </p>
      )}
      <Link
        href={`/rulli/${TEST_IDS[kind]}`}
        className="press mt-3 flex min-h-12 items-center justify-center rounded-full text-sm font-semibold"
        style={{ background: "var(--brand)", color: "var(--on-brand)" }}
      >
        Fallo adesso sui rulli
      </Link>
      {today && (
        <div className="mt-2 flex gap-2">
          <label className="sr-only" htmlFor="giorno-test">
            Giorno del test
          </label>
          <select
            id="giorno-test"
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setState("idle");
            }}
            className="min-h-11 flex-1 rounded-full border px-3 text-sm"
            style={{
              borderColor: "var(--border)",
              background: "var(--surface)",
            }}
          >
            {Array.from({ length: 8 }, (_, i) => addDays(today, i)).map((d) => (
              <option key={d} value={d}>
                {dayName(d, today)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={state === "busy" || !ftp || data?.source === "demo"}
            onClick={plan}
            className="press min-h-11 rounded-full border px-4 text-sm font-semibold disabled:opacity-50"
            style={{ borderColor: "var(--border)", color: "var(--accent-ink)" }}
          >
            {state === "busy" ? "Metto…" : "Metti nel calendario"}
          </button>
        </div>
      )}
      {msg && (
        <p
          className="mt-2 text-[13px]"
          role="status"
          style={{
            color:
              state === "error" ? "var(--critical-ink)" : "var(--good-ink)",
          }}
        >
          {msg}
        </p>
      )}
    </section>
  );
}
