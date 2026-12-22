"use client";

// The player of the Rulli app (20 December 2026, «versione unita» chosen among the previews: «il player centralo in una pagina
// senza che io col dito scorra»). Everything fits one screen, nothing scrolls: the power box takes the height that is
// left and its numbers grow and shrink with it (container units), so the same layout holds on a large phone and on a
// small phone. The box takes the colour of the zone of the power being ridden (3-second average). The rest of the
// player (devices, sprint, recalibration, finish and upload) is MasCoach's, from Player.tsx and the same engine.
import {
  IconDots,
  IconMinus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerSkipBack,
  IconPlayerSkipForward,
  IconPlus,
  IconVolume,
  IconVolumeOff,
  IconX,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { guardBack } from "@/lib/native";
import { DFA_VT1, DFA_VT2 } from "@/lib/physio/dfa";
import { band, powerZone, stepRoles, stepShare, ZONE_NAME } from "@/lib/player/rideScreen";
import { stepRemaining } from "@/lib/player/session";
import { SPRINT_WATTS } from "@/lib/player/sprint";
import type { PlayerStep, PlayerWorkout } from "@/lib/player/timeline";
import { fmt, fmtClock } from "../format";
import type { PlayerEngine, PlayerView } from "./engine";
import {
  BeforeStart,
  DeviceCard,
  DroppedAlert,
  ExitSheet,
  FinishSheet,
  KINDS_CLICK,
  ModeSelector,
  RecalSheet,
  shortDuration,
  SprintAlert,
  sprintLevel,
  SprintSheet,
  SprintToggle,
} from "./Player";
import { usePlayer } from "./usePlayer";

const surface = { background: "var(--surface)", boxShadow: "var(--card-shadow)" };
/** Text on a zone colour: dark, white on the dark Z7 of Day and Paper. */
const zoneInk = (z: number) => (z >= 7 ? "var(--z7-ink)" : "var(--z-ink)");

function statusLine(view: PlayerView): string | null {
  const s = view.session;
  if (s.status === "ready") return "Inizia a pedalare per partire";
  if (s.status === "paused") return "In pausa";
  if (s.autoPaused) return "In pausa: riprendi a pedalare";
  if (s.status === "done") return "Allenamento finito";
  return null;
}

/** The big box: zone, target, watts, the ERG window, time left in the step and its progress. */
/** ERG or resistance, always in sight on the power box (asked for in the page, not only in the «⋯» sheet). During a sprint the trainer is in
 *  resistance whatever the choice, as in MasCoach's player. */
function ModeSwitch({ view, engine, ink }: { view: PlayerView; engine: PlayerEngine; ink: string }) {
  const active = view.sprint.phase !== "off" ? "resistance" : view.session.mode;
  const opt = (mode: "erg" | "resistance", text: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={active === mode}
      className="min-h-11 rounded-full px-3.5 text-[13px] font-semibold leading-none"
      style={active === mode ? { background: "rgba(255,255,255,.62)", color: "var(--z-ink)" } : { color: ink, opacity: 0.8 }}
      onClick={() => engine.setMode(mode)}
    >
      {text}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Modalità del rullo" className="flex shrink-0 rounded-full p-0.5" style={{ background: "rgba(0,0,0,.12)" }}>
      {opt("erg", "ERG")}
      {opt("resistance", "Resistenza")}
    </div>
  );
}

function PowerBox({ workout, view, engine, roles, step }: { workout: PlayerWorkout; view: PlayerView; engine: PlayerEngine; roles: string[]; step: PlayerStep | undefined }) {
  const s = view.session;
  const sprinting = view.sprint.phase === "go";
  const free = Boolean(step?.free) && !sprinting;
  const resistance = s.mode === "resistance" || sprinting || free;
  const riding = s.status === "running" && !s.autoPaused && view.power !== null;
  // The colour follows the power ridden; before the start and in a pause, the zone of the step.
  const zone = riding ? powerZone(view.power!, workout.ftp) : (step?.zone ?? 1);
  const ink = zoneInk(zone);
  const left = Math.ceil(stepRemaining(s, workout.steps));
  const progress = step ? Math.min(1, Math.max(0, (s.pos - step.start) / step.secs)) : 0;
  const k = step && step.index >= s.scaleFrom ? s.scale : 1;
  const b = !resistance && riding && view.target > 0 ? band(view.power!, view.target) : null;
  const status = statusLine(view);
  const role = step ? roles[step.index] : "";
  const end = /^Ripetuta/.test(role) ? "alla fine della ripetuta" : /^Recupero/.test(role) ? "alla fine del recupero" : "alla fine dello step";
  return (
    <section
      aria-label="Potenza"
      className="rp-box relative flex min-h-[176px] flex-1 flex-col overflow-hidden rounded-[22px] px-4 pb-3 pt-3"
      style={{ background: `var(--z${zone})`, color: ink, containerType: "size", containerName: "rp", transition: "background-color .6s ease" }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="num min-w-0 truncate rounded-full px-2.5 py-1 text-[13px] font-semibold leading-none" style={{ background: "rgba(255,255,255,.38)", color: "var(--z-ink)" }}>
          Z{zone} · {ZONE_NAME[zone]}
        </span>
        <ModeSwitch view={view} engine={engine} ink={ink} />
      </div>

      {/* The watts: as big as the box allows. */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
        <div className="rp-watts num flex items-baseline font-semibold leading-[0.9] tracking-tight" style={{ fontSize: "clamp(56px, min(30cqh, 36cqw), 132px)" }} aria-live="off">
          {fmt(view.power)}
          <span className="ml-1 font-medium opacity-70" style={{ fontSize: "clamp(18px, 7cqh, 30px)" }}>W</span>
        </div>
        <div className="num mt-1 text-center text-[15px] font-semibold">
          {resistance ? `livello ${sprinting ? sprintLevel(view) : s.level} / ${view.levels.length - 1}` : `obiettivo ${fmt(view.target)} W`}
        </div>
        <div className="num text-center text-[13px] font-medium opacity-85" role="status">
          {status ??
            (free
              ? `a tutta · circa ${fmt(step?.from)} W`
              : view.refused
                ? "rifiutato dal rullo"
                : b
                  ? `media 3 secondi · ${b.state}`
                  : "media 3 secondi")}
          {!status && !resistance && s.offset ? ` · ${s.offset > 0 ? "+" : ""}${s.offset} W` : ""}
        </div>
        {/* The ERG window (target ± 3%) and where the power is. */}
        {!resistance && (
          <div className="rp-tall relative mt-2 h-2.5 w-full max-w-[320px] rounded-full" style={{ background: "rgba(0,0,0,.14)" }} aria-hidden>
            {b && (
              <>
                <span className="absolute inset-y-0 rounded-full" style={{ left: `${b.lo * 100}%`, width: `${(b.hi - b.lo) * 100}%`, background: "rgba(255,255,255,.75)" }} />
                <span className="absolute -top-1 h-[18px] w-[4px] -translate-x-1/2 rounded-full" style={{ left: `${b.at * 100}%`, background: ink }} />
              </>
            )}
          </div>
        )}
      </div>

      {/* Time left in the step. */}
      <div className="mt-2 border-t pt-2" style={{ borderColor: "rgba(0,0,0,.14)" }}>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="num font-semibold leading-none" style={{ fontSize: "clamp(30px, 13cqh, 56px)" }}>{fmtClock(left)}</div>
            <div className="mt-1 truncate text-[13px] opacity-85">{end}</div>
          </div>
          {step && <div className="num shrink-0 pb-0.5 text-right text-[13px] font-medium opacity-85">{stepShare(step, workout.ftp, k)}</div>}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(0,0,0,.14)" }} aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: ink, opacity: 0.75 }} />
        </div>
      </div>
    </section>
  );
}

/** «Poi»: the next step, with its zone. */
function NextStep({ workout, view, roles }: { workout: PlayerWorkout; view: PlayerView; roles: string[] }) {
  const s = view.session;
  const next = workout.steps[s.stepIndex + 1];
  const k = next && next.index >= s.scaleFrom ? s.scale : 1;
  const w = (x: number) => Math.round(x * k);
  return (
    <div className="rp-next flex shrink-0 items-center gap-3 overflow-hidden rounded-2xl py-2 pl-0 pr-3" style={surface}>
      <span className="h-9 w-1.5 shrink-0 rounded-r-full" style={{ background: next ? `var(--z${next.zone})` : "var(--border)" }} aria-hidden />
      <span className="text-[13px] text-muted">Poi</span>
      <span className="num min-w-0 flex-1 truncate text-sm font-medium">
        {next ? `${roles[next.index]} · ${shortDuration(next.secs)} · ${next.ramp ? `${w(next.from)}→${w(next.to)}` : w(next.from)} W` : "Fine dell'allenamento"}
      </span>
    </div>
  );
}

function Metric({ label, value, unit, sub, color }: { label: string; value: string; unit?: string; sub?: string | null; color?: string }) {
  return (
    <div className="min-w-0 px-3 py-2">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="num flex items-baseline gap-1">
        <span className="text-[28px] font-semibold leading-tight" style={color ? { color } : undefined}>{value}</span>
        {unit && <span className="text-[13px] text-muted">{unit}</span>}
      </div>
      <div className="num h-4 truncate text-[13px] leading-4 text-muted">{sub ?? ""}</div>
    </div>
  );
}

/** Heart, cadence (with the step's target) and DFA α1 (coloured against 0.75 and 0.5; grey when not reliable). */
function Metrics({ view, step }: { view: PlayerView; step: PlayerStep | undefined }) {
  const cad = step?.cadence;
  const d = view.dfa;
  const a = d && view.devices.hr.status === "connected" ? d.alpha1 : null;
  const dfaColor = a === null ? undefined : !d!.reliable ? "var(--muted)" : a >= DFA_VT1 ? "var(--hrv-ink)" : a >= DFA_VT2 ? "var(--warning-ink)" : "var(--critical-ink)";
  const dfaSub = a === null ? "serve la fascia" : !d!.reliable ? "poco affidabile" : a >= DFA_VT1 ? "aerobico" : a >= DFA_VT2 ? "sopra VT1" : "sopra VT2";
  const cadSub = cad ? `ob. ${Math.round(cad.lo) === Math.round(cad.hi) ? Math.round(cad.lo) : `${Math.round(cad.lo)}–${Math.round(cad.hi)}`}` : null;
  return (
    <section className="grid shrink-0 grid-cols-3 divide-x overflow-hidden rounded-2xl" style={{ ...surface, borderColor: "var(--border)" }} aria-label="Metriche">
      <Metric label="Cuore" value={fmt(view.hr)} unit="bpm" />
      <Metric label="Cadenza" value={fmt(view.cadence)} unit="rpm" sub={cadSub} />
      <Metric label="DFA α1" value={a === null ? "—" : fmt(a, 2)} sub={dfaSub} color={dfaColor} />
    </section>
  );
}

/** The whole session, ridden part faded, with the ridden power and where you are. */
function SessionProfile({ workout, view }: { workout: PlayerWorkout; view: PlayerView }) {
  const s = view.session;
  const steps = workout.steps;
  const total = Math.max(1, workout.totalSecs);
  const maxW = Math.max(workout.ftp * 1.2, ...steps.map((x) => Math.max(x.from, x.to))) * 1.08;
  const H = 100;
  const X = (sec: number) => (sec / total) * 1000;
  const Y = (w: number) => H - (Math.min(w, maxW) / maxW) * H;
  const k = (st: PlayerStep) => (st.index >= s.scaleFrom ? s.scale : 1);
  const gap = Math.max(5, (3 * total) / 1000);
  const traces: string[] = [];
  let pts: string[] = [];
  view.trace.forEach((p, i) => {
    const prev = view.trace[i - 1];
    if (prev && (p.pos < prev.pos || p.pos - prev.pos > gap)) {
      traces.push(pts.join(" "));
      pts = [];
    }
    pts.push(`${X(p.pos).toFixed(1)},${Y(p.w).toFixed(1)}`);
  });
  if (pts.length) traces.push(pts.join(" "));
  return (
    <section className="shrink-0 rounded-2xl px-3 pb-1.5 pt-2" style={surface} aria-label="Profilo della seduta">
      <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="block h-9 w-full min-[400px]:h-10" role="img" aria-label="Profilo con la potenza pedalata">
        {steps.map((st) => (
          <polygon
            key={st.index}
            points={`${X(st.start)},${H} ${X(st.start)},${Y(st.from * k(st))} ${X(st.start + st.secs)},${Y(st.to * k(st))} ${X(st.start + st.secs)},${H}`}
            fill={`var(--z${st.zone})`}
            opacity={st.start + st.secs <= s.pos ? 0.4 : 0.95}
          />
        ))}
        {traces.map((p, i) => (
          <polyline key={i} points={p} fill="none" stroke="var(--foreground)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        ))}
        <line x1={X(s.pos)} x2={X(s.pos)} y1={0} y2={H} stroke="var(--foreground)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="num flex justify-between text-[13px] text-muted">
        <span>{fmtClock(s.pos)}</span>
        <span>−{fmtClock(Math.max(0, total - s.pos))}</span>
      </div>
    </section>
  );
}

function Round({ label, onClick, children, primary = false, disabled = false }: { label: string; onClick: () => void; children: React.ReactNode; primary?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-full disabled:opacity-40 ${primary ? "h-16 w-16" : "h-14 w-14"}`}
      style={primary ? { background: "var(--brand)", color: "var(--on-brand)" } : { background: "var(--neutral-bg)" }}
    >
      {children}
    </button>
  );
}

/** Everything that is not needed every second: trainer mode, recalibration, sprints, sound, previous step, devices. */
function OptionsSheet({ view, engine, hasSprint, onRecal, onSprint, onClose }: {
  view: PlayerView; engine: PlayerEngine; hasSprint: boolean; onRecal: () => void; onSprint: () => void; onClose: () => void;
}) {
  const s = view.session;
  const done = s.status === "done";
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" style={{ background: "rgba(10, 12, 20, 0.55)" }} role="dialog" aria-modal="true" aria-label="Opzioni della seduta" onClick={onClose}>
      <div
        className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
        style={{ background: "var(--surface)", boxShadow: "var(--tip-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full" style={{ background: "var(--border)" }} aria-hidden />
        <h2 className="mb-2 text-base font-semibold">Opzioni</h2>
        <div className="flex"><ModeSelector view={view} engine={engine} /></div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={done} className="min-h-12 rounded-xl px-3 text-sm font-medium disabled:opacity-40" style={s.scale < 1 ? { background: "var(--accent-bg)", color: "var(--accent-ink)" } : { background: "var(--neutral-bg)" }} onClick={onRecal}>
            Ricalibra · {Math.round(s.scale * 100)}%
          </button>
          <button type="button" className="flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium" style={{ background: "var(--neutral-bg)" }} onClick={() => engine.toggleSound()}>
            {view.sound ? <IconVolume size={18} aria-hidden /> : <IconVolumeOff size={18} aria-hidden />} Suoni {view.sound ? "accesi" : "spenti"}
          </button>
          <button type="button" disabled={done || s.status === "ready"} className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium disabled:opacity-40" style={{ background: "var(--neutral-bg)" }} onClick={() => engine.skip(-1)}>
            <IconPlayerSkipBack size={18} aria-hidden /> Torna allo step precedente
          </button>
        </div>
        {hasSprint && (
          <div className="mt-3 rounded-xl px-3 py-1" style={{ background: "var(--neutral-bg)" }}>
            <SprintToggle view={view} engine={engine} onSettings={onSprint} />
          </div>
        )}
        <div className="mb-2 mt-4 text-[13px] text-muted">Strumenti · si collegano a mano, a ogni seduta</div>
        <div className="space-y-2">
          {KINDS_CLICK.map((k) => (
            <DeviceCard key={k} kind={k} d={view.devices[k]} engine={engine} />
          ))}
        </div>
        {view.devices.click.name && (
          <p className="mt-2 text-[13px] leading-snug text-muted">
            Pomello: <b>+</b> più · <b>B</b> meno · <b>A</b> pausa e riprendi · <b>Y</b> step successivo · <b>Z</b> ERG o resistenza
          </p>
        )}
        <button type="button" className="mt-4 min-h-12 w-full rounded-xl px-4 text-sm font-medium" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }} onClick={onClose}>
          Fatto
        </button>
      </div>
    </div>
  );
}

/** `activityLink`: «Apri l'uscita» at the end; only where the app has the page of a ride (the single app). */
export function RulliPlayer({ workout, onExit, activityLink = false }: { workout: PlayerWorkout; onExit: () => void; activityLink?: boolean }) {
  const { engine, view } = usePlayer(workout);
  const [asking, setAsking] = useState(false);
  const [options, setOptions] = useState(false);
  const [recal, setRecal] = useState(false);
  const [sprintSettings, setSprintSettings] = useState(false);
  const roles = useMemo(() => stepRoles(workout), [workout]);
  const s = view.session;
  const step = workout.steps[s.stepIndex];
  const showFinish = s.status === "done";
  const running = s.status === "running";
  const hasSprint = workout.steps.some((st) => Math.max(st.from, st.to) >= SPRINT_WATTS[0]);
  const recording = view.recording;
  const close = () => (recording ? setAsking(true) : onExit());

  // Android's Back button: an open sheet first, then «end the ride?», then out.
  useEffect(
    () =>
      guardBack(() => {
        if (showFinish) onExit();
        else if (recal) setRecal(false);
        else if (sprintSettings) setSprintSettings(false);
        else if (options) setOptions(false);
        else if (asking) setAsking(false);
        else if (recording) setAsking(true);
        else onExit();
        return true;
      }),
    [asking, options, recal, sprintSettings, showFinish, recording, onExit],
  );

  const adjust = s.mode === "erg" && view.sprint.phase !== "go" && !step?.free ? "5 W" : "un livello";
  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] flex-col overflow-hidden" style={{ background: "var(--background)" }}>
      <header className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))]">
        <button type="button" aria-label="Chiudi la seduta" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={surface} onClick={close}>
          <IconX size={20} aria-hidden />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-[15px] font-semibold leading-tight">{workout.name}</h1>
          <div className="num truncate text-[13px] text-muted">
            {step ? roles[step.index] : ""} · {fmtClock(s.pos)} / {fmtClock(workout.totalSecs)}
          </div>
        </div>
        <button type="button" aria-label="Opzioni: modalità, ricalibra, sprint, suoni, strumenti" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={surface} onClick={() => setOptions(true)}>
          <IconDots size={20} aria-hidden />
        </button>
      </header>

      {/* Before the start the «Prima di partire» card takes the room of the heart, cadence and DFA (still empty);
          on a short screen the session profile gives way too, so the power box never shrinks to nothing. */}
      <main className={`flex min-h-0 flex-1 flex-col gap-2 px-3 ${s.status === "ready" ? "rp-ready" : ""}`}>
        {s.status === "ready" ? <BeforeStart view={view} engine={engine} kinds={KINDS_CLICK} /> : <DroppedAlert view={view} engine={engine} kinds={KINDS_CLICK} />}
        <SprintAlert view={view} />
        {s.scale < 1 && (
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-sm font-medium" style={{ background: "var(--warning-bg)", color: "var(--warning-ink)" }}>
            <span>Seduta al {Math.round(s.scale * 100)}%</span>
            <button type="button" className="min-h-9 text-[13px] font-normal underline underline-offset-2" onClick={() => engine.recalibrate(1)}>Annulla</button>
          </div>
        )}
        <PowerBox workout={workout} view={view} engine={engine} roles={roles} step={step} />
        <NextStep workout={workout} view={view} roles={roles} />
        {s.status !== "ready" && <Metrics view={view} step={step} />}
        <div className="rp-ready-opt shrink-0">
          <SessionProfile workout={workout} view={view} />
        </div>
      </main>

      <footer className="flex shrink-0 items-center justify-around gap-2 px-4 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2">
        <Round label={`Meno ${adjust}`} onClick={() => engine.adjust(-1)} disabled={showFinish}><IconMinus size={24} aria-hidden /></Round>
        <Round label={running ? "Pausa" : "Avvia"} onClick={() => engine.play()} disabled={showFinish} primary>
          {running ? <IconPlayerPause size={28} aria-hidden /> : <IconPlayerPlay size={28} aria-hidden />}
        </Round>
        <Round label={`Più ${adjust}`} onClick={() => engine.adjust(1)} disabled={showFinish}><IconPlus size={24} aria-hidden /></Round>
        <Round label="Salta allo step successivo" onClick={() => engine.skip(1)} disabled={showFinish}><IconPlayerSkipForward size={24} aria-hidden /></Round>
      </footer>

      {options && !showFinish && (
        <OptionsSheet
          view={view}
          engine={engine}
          hasSprint={hasSprint}
          onRecal={() => (setOptions(false), setRecal(true))}
          onSprint={() => (setOptions(false), setSprintSettings(true))}
          onClose={() => setOptions(false)}
        />
      )}
      {asking && !showFinish && (
        <ExitSheet
          onSave={() => {
            setAsking(false);
            void engine.finish();
          }}
          onStay={() => setAsking(false)}
          onDiscard={async () => {
            await engine.discard();
            onExit();
          }}
        />
      )}
      {recal && !showFinish && <RecalSheet view={view} workout={workout} engine={engine} onClose={() => setRecal(false)} />}
      {sprintSettings && !showFinish && <SprintSheet view={view} engine={engine} onClose={() => setSprintSettings(false)} />}
      {showFinish && <FinishSheet view={view} engine={engine} workout={workout} onClose={onExit} activityLink={activityLink} />}
    </div>
  );
}
