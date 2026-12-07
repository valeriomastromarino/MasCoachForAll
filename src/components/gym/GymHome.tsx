"use client";

// The «Palestra» page (7 December 2026): the ready-made sessions with «Inizia», the session left open, today's «Pesi» or
// Pilates from the calendar (the session is paired with it) and the exercises with their videos.
import { IconBarbell, IconPlayerPlayFilled, IconTrash } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CalendarData } from "@/lib/calendar";
import { todayIso } from "@/lib/dates";
import { EXERCISES, exerciseById, planById, PLANS } from "@/lib/gym/exercises";
import { resumable, type GymSession } from "@/lib/gym/session";
import { apiFetch } from "../data/transport";
import { PageTitle } from "../sections/SectionPage";
import { AddVideoButton, ExerciseVideo } from "./ExerciseVideo";
import { clearSession, customVideoIds, type GymEvent, loadSession, removeCustomVideo, setGymEvent, useVideoVersion } from "./store";

const card = "rounded-[20px] p-4";
const cardStyle = { background: "var(--surface)", boxShadow: "var(--card-shadow)" };

/** Today's weights or Pilates on the calendar, if any. */
function useTodayGym(): GymEvent | null {
  const [ev, setEv] = useState<GymEvent | null>(null);
  useEffect(() => {
    let alive = true;
    const today = todayIso();
    apiFetch(`/api/calendar?from=${today}&to=${today}`)
      .then((r) => (r.ok ? (r.json() as Promise<CalendarData>) : null))
      .then((c) => {
        const w = c?.workouts.find((x) => x.date === today && (x.type === "WeightTraining" || x.type === "Pilates"));
        if (alive && w) setEv({ id: w.id, type: w.type!, name: w.name });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return ev;
}

function Resume() {
  const [s, setS] = useState<GymSession | null>(null);
  useEffect(() => {
    const saved = loadSession();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device after the first paint
    if (saved && resumable(saved, saved.planId, Date.now())) setS(saved);
  }, []);
  const plan = s ? planById(s.planId) : null;
  if (!s || !plan) return null;
  const total = plan.items.reduce((t, i) => t + i.sets, 0);
  return (
    <section className={card} style={{ background: "var(--accent-bg)" }} aria-label="Seduta in corso">
      <div className="text-[13px] font-semibold uppercase tracking-wide" style={{ color: "var(--accent-ink)" }}>
        Seduta in corso
      </div>
      <div className="mt-1 text-lg font-semibold">{plan.name}</div>
      <p className="text-sm text-muted">
        {s.log.length} serie su {total}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={`/palestra/${plan.id}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
          <IconPlayerPlayFilled size={16} aria-hidden /> Riprendi
        </Link>
        <button type="button" className="min-h-11 rounded-full px-4 text-sm font-medium text-muted" onClick={() => (clearSession(), setS(null))}>
          Lasciala perdere
        </button>
      </div>
    </section>
  );
}

function Exercises() {
  const v = useVideoVersion();
  const [mine, setMine] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void customVideoIds().then((ids) => alive && setMine(ids));
    return () => {
      alive = false;
    };
  }, [v]);
  return (
    <section className={card} style={cardStyle} aria-labelledby="esercizi">
      <h2 id="esercizi" className="text-lg font-semibold">
        Esercizi e video
      </h2>
      <p className="mt-0.5 text-sm text-muted">Quelli senza video li puoi riprendere tu: 10 secondi di lato bastano, restano sul telefono.</p>
      <ul className="mt-3 divide-y" style={{ borderColor: "var(--border)" }}>
        {EXERCISES.map((ex) => {
          const own = mine.includes(ex.id);
          return (
            <li key={ex.id} className="flex items-center gap-3 py-2.5" style={{ borderColor: "var(--border)" }}>
              <div className="w-14 shrink-0">
                <ExerciseVideo ex={ex} height="72px" small />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium leading-tight">{ex.name}</div>
                <div className="text-[13px] text-muted">{own ? "Il tuo video" : ex.video ? "Video di Your Move" : "Senza video"}</div>
              </div>
              {own ? (
                <button type="button" aria-label={`Togli il tuo video di ${ex.name}`} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted" onClick={() => void removeCustomVideo(ex.id)}>
                  <IconTrash size={18} aria-hidden />
                </button>
              ) : (
                <AddVideoButton ex={ex} label={ex.video ? "Il tuo" : "Aggiungi"} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function GymHome() {
  const today = useTodayGym();
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-4">
      <PageTitle sub="Un esercizio alla volta, con il video">Palestra</PageTitle>
      <Resume />
      {today && (
        <section className={card} style={cardStyle} aria-label="Oggi in calendario">
          <div className="flex items-center gap-2 text-sm font-medium">
            <IconBarbell size={18} aria-hidden style={{ color: "var(--accent-ink)" }} /> Oggi in calendario: {today.name}
          </div>
          <p className="mt-1 text-[13px] text-muted">La seduta che scegli qui sotto si abbina a questo allenamento su Intervals.</p>
        </section>
      )}
      {PLANS.map((p) => {
        const sets = p.items.reduce((t, i) => t + i.sets, 0);
        return (
          <section key={p.id} className={card} style={cardStyle} aria-labelledby={`scheda-${p.id}`}>
            <h2 id={`scheda-${p.id}`} className="text-lg font-semibold leading-tight">
              {p.name}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{p.sub}</p>
            <p className="num mt-2 text-[13px] text-muted">
              {p.mins}′ · {p.items.length} esercizi · {sets} serie
            </p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {p.items.map((it) => (
                <li key={it.ex} className="rounded-full px-2.5 py-1 text-[13px]" style={{ background: "var(--neutral-bg)" }}>
                  {exerciseById(it.ex)?.name}
                </li>
              ))}
            </ul>
            <Link
              href={`/palestra/${p.id}`}
              onClick={() => setGymEvent(today)}
              className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold"
              style={{ background: "var(--brand)", color: "var(--on-brand)" }}
            >
              <IconPlayerPlayFilled size={16} aria-hidden /> Inizia
            </Link>
          </section>
        );
      })}
      <Exercises />
      <p className="px-1 pb-2 text-[13px] text-muted">
        Video degli esercizi:{" "}
        <a href="https://ymove.app" target="_blank" rel="noreferrer" className="underline">
          Exercise video by Your Move
        </a>
        .
      </p>
    </div>
  );
}
