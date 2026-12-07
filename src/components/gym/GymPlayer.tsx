"use client";

// The gym player, layout A «Guidata» (chosen by the athlete on 7 December 2026): one exercise at a time on the whole screen,
// with its looped video, three cues, − / + for reps and kilos and one big button. «Serie fatta» starts the rest by itself
// (countdown, beeps in the last 3 seconds), then the next set comes back on the same screen.
import { IconCheck, IconPlayerPlayFilled, IconVolume, IconVolumeOff, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toIsoDate } from "@/lib/dates";
import { exerciseById, type GymExercise, type GymPlan } from "@/lib/gym/exercises";
import * as G from "@/lib/gym/session";
import { guardBack, keepScreenOn } from "@/lib/native";
import { logError } from "../data/errlog";
import { apiFetch } from "../data/transport";
import { ExerciseVideo } from "./ExerciseVideo";
import { clearSession, loadLoads, loadSession, saveLoads, saveSession, takeGymEvent } from "./store";

const card = { background: "var(--surface)", boxShadow: "var(--card-shadow)" };
const ROUND = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full";

const exOf = (plan: GymPlan, i: number): GymExercise => exerciseById(plan.items[i].ex)!;
const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.max(0, Math.floor(secs % 60))).padStart(2, "0")}`;
const localIso = (ms: number) => {
  const d = new Date(ms);
  return `${toIsoDate(d)}T${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":")}`;
};

/** «6 × 60 kg», «40″», «10 per lato»: what a set asks. */
function setLabel(ex: GymExercise, v: { reps: number; secs: number; kg: number }): string {
  const side = G.sideText(ex);
  const amount = ex.mode === "hold" ? `${v.secs}″` : `${v.reps}`;
  const load = ex.load === "kg" ? (v.kg ? ` · ${G.kgText(v.kg)} kg` : " · corpo libero") : "";
  return `${amount}${side ? ` ${side}` : ""}${load}`;
}

/** Beeps and a short vibration: audio can only start after a tap, so it is prepared on the first one. */
function useBeep(on: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  const unlock = useCallback(() => {
    try {
      ctx.current ??= new AudioContext();
      void ctx.current.resume();
    } catch {
      ctx.current = null;
    }
  }, []);
  const beep = useCallback(
    (freq: number, ms: number) => {
      navigator.vibrate?.(ms);
      if (!on || !ctx.current) return;
      try {
        const osc = ctx.current.createOscillator();
        const gain = ctx.current.createGain();
        osc.frequency.value = freq;
        gain.gain.value = 0.15;
        osc.connect(gain).connect(ctx.current.destination);
        osc.start();
        osc.stop(ctx.current.currentTime + ms / 1000);
      } catch {
        // No audio: the countdown is still on screen.
      }
    },
    [on],
  );
  return { beep, unlock };
}

/** Screen always on during the session: the app's native flag and the browser's wake lock. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = async () => {
      try {
        if (document.visibilityState === "visible" && !lock) lock = (await navigator.wakeLock?.request("screen")) ?? null;
        lock?.addEventListener("release", () => (lock = null));
      } catch {
        // Not allowed (battery saver): nothing to do.
      }
    };
    keepScreenOn(true);
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      keepScreenOn(false);
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, []);
}

function Stepper({ value, unit, onMinus, onPlus, label }: { value: string; unit: string; onMinus: () => void; onPlus: () => void; label: string }) {
  const btn = "flex h-12 w-12 items-center justify-center rounded-xl text-2xl leading-none";
  return (
    <div className="flex flex-1 items-center justify-between rounded-2xl p-1.5" style={{ background: "var(--neutral-bg)" }} role="group" aria-label={label}>
      <button type="button" className={btn} style={{ background: "var(--surface)" }} onClick={onMinus} aria-label={`${label}: meno`}>
        −
      </button>
      <div className="text-center" aria-live="polite">
        <div className="num text-[28px] font-semibold leading-none">{value}</div>
        <div className="mt-0.5 text-[13px] text-muted">{unit}</div>
      </div>
      <button type="button" className={btn} style={{ background: "var(--surface)" }} onClick={onPlus} aria-label={`${label}: più`}>
        +
      </button>
    </div>
  );
}

/** The ring of the rest (or of a held exercise): seconds left, filled as the time goes. */
function Ring({ left, total, label, tone = "var(--brand)" }: { left: number; total: number; label: string; tone?: string }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.min(1, Math.max(0, left / total)) : 0;
  return (
    <div className="relative mx-auto h-[170px] w-[170px]" role="timer" aria-label={`${label}: ${Math.ceil(left)} secondi`}>
      <svg viewBox="0 0 170 170" className="absolute inset-0" aria-hidden>
        <circle cx="85" cy="85" r={r} fill="none" stroke="var(--neutral-bg)" strokeWidth="12" />
        <circle cx="85" cy="85" r={r} fill="none" stroke={tone} strokeWidth="12" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform="rotate(-90 85 85)" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-[44px] font-semibold leading-none">{clock(Math.ceil(left))}</span>
        <span className="mt-1 text-[13px] font-semibold uppercase tracking-wider text-muted">{label}</span>
      </div>
    </div>
  );
}

const RPE_TEXT = ["", "Riposo", "Facilissima", "Facile", "Moderata", "Impegnativa", "Dura", "Dura", "Molto dura", "Durissima", "Massima"];

function Summary({ plan, s, now, onExit }: { plan: GymPlan; s: G.GymSession; now: number; onExit: () => void }) {
  const sum = G.summary(plan, s, now);
  const [rpe, setRpe] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | { error: string }>("idle");
  const save = async () => {
    setState("saving");
    const event = s.eventType === "Pilates" ? "Pilates" : "WeightTraining";
    try {
      const res = await apiFetch("/api/gym/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: event,
          name: `Palestra · ${plan.name}`,
          start: localIso(s.startedAt),
          secs: Math.max(60, sum.secs),
          description: G.describe(plan, s, s.finishedAt ?? now),
          rpe,
          eventId: s.eventId,
          externalId: `mascoach-gym-${s.id}`,
          kg: sum.kg,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      clearSession();
      setState("saved");
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      logError("palestra", "Seduta non salvata su Intervals", { error: e });
      setState({ error });
    }
  };
  const leave = () => {
    if (state !== "saved") clearSession();
    onExit();
  };
  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 pb-6 pt-2">
      <div>
        <h2 className="text-[22px] font-semibold">Seduta finita</h2>
        <p className="text-sm text-muted">{plan.name}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Tempo", clock(sum.secs).replace(/^(\d+):/, "$1′ ") + "″"],
          ["Serie", `${sum.sets} di ${sum.plannedSets}`],
          ["Sollevati", sum.kg ? `${sum.kg.toLocaleString("it-IT")} kg` : "—"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl p-3" style={card}>
            <div className="text-[13px] text-muted">{k}</div>
            <div className="num mt-1 text-lg font-semibold leading-tight">{v}</div>
          </div>
        ))}
      </div>
      <ul className="space-y-1.5 rounded-2xl p-4 text-sm" style={card}>
        {sum.lines.length ? (
          sum.lines.map((l) => (
            <li key={l.name}>
              <span className="font-medium">{l.name}</span> <span className="num text-muted">{l.text}</span>
            </li>
          ))
        ) : (
          <li className="text-muted">Nessuna serie registrata.</li>
        )}
      </ul>
      {sum.sets > 0 && state !== "saved" && (
        <div className="rounded-2xl p-4" style={card}>
          <div className="text-sm font-medium">Quanto è stata dura? {rpe ? <span className="text-muted">· {RPE_TEXT[rpe]}</span> : null}</div>
          <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="Fatica da 1 a 10">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={rpe === n}
                className="num h-11 rounded-xl text-base font-semibold"
                style={rpe === n ? { background: "var(--brand)", color: "var(--on-brand)" } : { background: "var(--neutral-bg)" }}
                onClick={() => setRpe(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      {typeof state === "object" && (
        <p className="rounded-xl px-3 py-2 text-sm" style={{ background: "var(--critical-bg)", color: "var(--critical-ink)" }} role="alert">
          {state.error}
        </p>
      )}
      {state === "saved" ? (
        <>
          <p className="rounded-xl px-3 py-2 text-sm font-medium" style={{ background: "var(--good-bg)", color: "var(--good-ink)" }} role="status">
            Salvata su Intervals.icu{s.eventId ? ", abbinata all'allenamento del calendario" : ""}.
          </p>
          <button type="button" className="h-14 w-full rounded-2xl text-[17px] font-semibold" style={{ background: "var(--brand)", color: "var(--on-brand)" }} onClick={leave}>
            Fatto
          </button>
        </>
      ) : (
        <>
          {sum.sets > 0 && (
            <button
              type="button"
              disabled={state === "saving"}
              className="h-14 w-full rounded-2xl text-[17px] font-semibold disabled:opacity-60"
              style={{ background: "var(--brand)", color: "var(--on-brand)" }}
              onClick={() => void save()}
            >
              {state === "saving" ? "Salvo…" : "Salva su Intervals"}
            </button>
          )}
          <button type="button" className="min-h-11 w-full rounded-2xl text-sm font-medium text-muted" onClick={leave}>
            {sum.sets > 0 ? "Chiudi senza salvare" : "Chiudi"}
          </button>
        </>
      )}
    </div>
  );
}

export function GymPlayer({ plan, onExit }: { plan: GymPlan; onExit: () => void }) {
  // Kilos used last time and the session: a session left open is taken up again, otherwise a new one starts.
  const [init] = useState(() => {
    const loads = loadLoads();
    const saved = loadSession();
    const ev = takeGymEvent();
    const at = Date.now();
    const session = G.resumable(saved, plan.id, at)
      ? saved!
      : G.startSession(plan, { id: at.toString(36), now: at, eventId: ev?.id ?? null, eventType: ev?.type ?? null, last: loads });
    return { loads, session };
  });
  const loads = init.loads;
  const [s, setS] = useState<G.GymSession>(init.session);
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSound] = useState(true);
  const [asking, setAsking] = useState(false);
  const { beep, unlock } = useBeep(sound);
  useAwake();

  // The clock: ends a rest or a hold when its time is up.
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      setS((cur) => G.tick(plan, cur, n, loads));
    }, 250);
    return () => clearInterval(t);
  }, [plan, loads]);

  // Saved after every change: a closed app takes the session up again where it was.
  useEffect(() => {
    saveSession(s);
    if (s.phase === "done" && s.finishedAt) saveLoads(G.lastLoads(s, loads, toIsoDate(new Date(s.finishedAt))));
  }, [s, loads]);

  // Beeps: the last 3 seconds of a rest or a hold, a longer one when it ends.
  const left = s.until !== null ? Math.max(0, (s.until - now) / 1000) : 0;
  const lastBeep = useRef<string>("");
  useEffect(() => {
    if (s.phase !== "rest" && s.phase !== "hold") return;
    const sec = Math.ceil(left);
    const key = `${s.phase}|${s.until}|${sec}`;
    if (sec >= 1 && sec <= 3 && lastBeep.current !== key) {
      lastBeep.current = key;
      beep(660, 90);
    }
  }, [left, s.phase, s.until, beep]);
  const prevPhase = useRef(s.phase);
  useEffect(() => {
    const p = prevPhase.current;
    prevPhase.current = s.phase;
    if ((p === "rest" && s.phase === "work") || (p === "hold" && s.phase !== "hold")) beep(990, 300);
  }, [s.phase, beep]);

  const act = (fn: (cur: G.GymSession) => G.GymSession) => {
    unlock();
    setS((cur) => fn(cur));
  };

  const close = useCallback(() => {
    if (s.phase === "done") return onExit();
    if (s.log.length === 0) {
      clearSession();
      return onExit();
    }
    setAsking(true);
  }, [s.phase, s.log.length, onExit]);

  // Android's back key: closes the question first, then asks before leaving.
  useEffect(
    () =>
      guardBack(() => {
        if (asking) setAsking(false);
        else close();
        return true;
      }),
    [asking, close],
  );

  const elapsed = Math.max(0, ((s.finishedAt ?? now) - s.startedAt) / 1000);

  if (s.phase === "done") {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto pt-[max(0.75rem,env(safe-area-inset-top))]" style={{ background: "var(--background)" }}>
        <Summary plan={plan} s={s} now={now} onExit={onExit} />
      </div>
    );
  }

  // During the rest the screen already shows what comes next, so the athlete can get the weights ready.
  const up = s.phase === "rest" ? G.nextPending(plan, s.log, s.item) : null;
  const shown = up?.item ?? s.item;
  const ex = exOf(plan, shown);
  const item = plan.items[shown];
  const values = up ? (up.item === s.item ? s : G.valuesIn(plan, s, up.item, loads)) : s;
  const setNo = (up?.set ?? s.set) + 1;
  const after = G.nextExercise(plan, up ? { ...s, item: up.item } : s);
  const afterLeft = after !== null ? plan.items[after].sets - G.setsDone(s.log, after) : 0;
  const side = G.sideText(ex);
  const nextSet = `${ex.mode === "hold" ? `${values.secs}″` : `${values.reps} ripetizioni`}${side ? ` ${side}` : ""}${ex.load === "kg" ? (values.kg ? ` · ${G.kgText(values.kg)} kg` : " · corpo libero") : ""}`;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: "var(--background)" }}>
      <header className="mx-auto flex w-full max-w-md items-center gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" aria-label="Chiudi la seduta" className={ROUND} style={card} onClick={close}>
          <IconX size={20} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold leading-tight">{plan.name}</h1>
          <div className="text-[13px] text-muted">
            Esercizio {shown + 1} di {plan.items.length}
          </div>
        </div>
        <span className="num text-base font-semibold" aria-label={`Tempo ${clock(elapsed)}`}>
          {clock(elapsed)}
        </span>
        <button type="button" aria-label={sound ? "Spegni i suoni" : "Accendi i suoni"} className={ROUND} style={card} onClick={() => setSound((v) => !v)}>
          {sound ? <IconVolume size={20} aria-hidden /> : <IconVolumeOff size={20} aria-hidden />}
        </button>
      </header>

      <nav className="mx-auto flex w-full max-w-md gap-1.5 px-4" aria-label="Esercizi">
        {plan.items.map((it, i) => {
          const done = G.setsDone(s.log, i);
          const full = done >= it.sets;
          return (
            <button
              key={i}
              type="button"
              className="flex h-6 flex-1 items-center"
              aria-label={`${exOf(plan, i).name}: ${done} di ${it.sets} serie`}
              aria-current={i === shown ? "step" : undefined}
              disabled={s.phase === "hold"}
              onClick={() => act((cur) => G.goTo(plan, cur, i, loads))}
            >
              <span className="block h-[5px] w-full rounded-full" style={{ background: i === shown ? "var(--brand)" : full ? "color-mix(in srgb, var(--brand) 45%, transparent)" : "var(--border)" }} />
            </button>
          );
        })}
      </nav>

      <main className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 pt-2">
        <ExerciseVideo key={ex.id} ex={ex} height="clamp(200px, 44dvh, 440px)" />
        <div>
          {s.phase === "rest" && <div className="text-[13px] font-semibold uppercase tracking-wide" style={{ color: "var(--accent-ink)" }}>Ora</div>}
          <h2 className="text-[22px] font-semibold leading-tight">{ex.name}</h2>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {ex.cues.map((c) => (
              <li key={c} className="rounded-full px-2.5 py-1 text-[13px] text-muted" style={{ background: "var(--neutral-bg)" }}>
                {c}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-baseline justify-between">
          <span className="text-[13px] font-semibold uppercase tracking-wide text-muted">
            Serie {setNo} di {item.sets}
            {side ? ` · ${side}` : ""}
          </span>
          <span className="text-[13px] text-muted">Recupero {clock(item.rest)}</span>
        </div>

        {s.phase === "work" && (
          <div className="flex gap-2">
            {ex.mode === "hold" ? (
              <Stepper label="Secondi" value={String(s.secs)} unit="secondi" onMinus={() => act((c) => G.adjust(plan, c, "secs", -1))} onPlus={() => act((c) => G.adjust(plan, c, "secs", 1))} />
            ) : (
              <Stepper label="Ripetizioni" value={String(s.reps)} unit="ripetizioni" onMinus={() => act((c) => G.adjust(plan, c, "reps", -1))} onPlus={() => act((c) => G.adjust(plan, c, "reps", 1))} />
            )}
            {ex.load === "kg" && (
              <Stepper label="Chili" value={s.kg ? G.kgText(s.kg) : "0"} unit={s.kg ? "kg" : "corpo libero"} onMinus={() => act((c) => G.adjust(plan, c, "kg", -1))} onPlus={() => act((c) => G.adjust(plan, c, "kg", 1))} />
            )}
          </div>
        )}

        {s.phase === "hold" && <Ring left={left} total={s.secs} label="Tieni" tone="var(--good)" />}

        {s.phase === "rest" && (
          <div className="rounded-2xl p-4" style={card}>
            <Ring left={left} total={(s.until! - s.from!) / 1000} label="Recupero" />
            <p className="num mt-2 text-center text-sm text-muted">Poi {nextSet}</p>
            <div className="mt-3 flex gap-2">
              {[
                ["−15″", () => act((c) => G.changeRest(c, -15))],
                ["+15″", () => act((c) => G.changeRest(c, 15))],
              ].map(([t, fn]) => (
                <button key={t as string} type="button" className="h-11 flex-1 rounded-xl text-sm font-semibold" style={{ background: "var(--neutral-bg)" }} onClick={fn as () => void}>
                  {t as string}
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      <footer className="mx-auto w-full max-w-md space-y-2 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold"
          style={{ background: s.phase === "rest" ? "var(--accent-bg)" : "var(--brand)", color: s.phase === "rest" ? "var(--accent-ink)" : "var(--on-brand)" }}
          onClick={() => act((c) => (c.phase === "rest" ? G.skipRest(plan, c, Date.now(), loads) : G.primary(plan, c, Date.now())))}
        >
          {s.phase === "rest" ? (
            "Sono pronto"
          ) : s.phase === "hold" ? (
            <>
              <IconCheck size={20} aria-hidden /> Fatto
            </>
          ) : ex.mode === "hold" ? (
            <>
              <IconPlayerPlayFilled size={18} aria-hidden /> Avvia {s.secs}″
            </>
          ) : (
            <>
              <IconCheck size={20} aria-hidden /> Serie fatta
            </>
          )}
        </button>
        <p className="truncate text-[13px]">
          {after !== null ? (
            <>
              <span className="text-muted">Poi</span> <b>{exOf(plan, after).name}</b>{" "}
              <span className="num text-muted">
                {afterLeft} × {setLabel(exOf(plan, after), G.valuesIn(plan, s, after, loads))}
              </span>
            </>
          ) : (
            <span className="text-muted">Ultimo esercizio</span>
          )}
        </p>
      </footer>

      {asking && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center" style={{ background: "color-mix(in srgb, var(--foreground) 40%, transparent)" }} onClick={() => setAsking(false)}>
          <div role="dialog" aria-modal="true" aria-label="Chiudere la seduta?" className="w-full max-w-md space-y-2 rounded-t-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" style={{ background: "var(--surface)" }} onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">Chiudere la seduta?</h2>
            <p className="text-sm text-muted">
              {s.log.length} {s.log.length === 1 ? "serie fatta" : "serie fatte"}. Puoi finirla adesso e salvarla, o uscire e riprenderla più tardi.
            </p>
            <button type="button" className="h-14 w-full rounded-2xl text-base font-semibold" style={{ background: "var(--brand)", color: "var(--on-brand)" }} onClick={() => (setAsking(false), act((c) => G.finish(c, Date.now())))}>
              Finisci e salva
            </button>
            <button type="button" className="min-h-12 w-full rounded-2xl text-base font-medium" style={{ background: "var(--neutral-bg)" }} onClick={onExit}>
              Esci, la riprendo dopo
            </button>
            <button type="button" className="min-h-11 w-full text-sm text-muted" onClick={() => setAsking(false)}>
              Continua
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
