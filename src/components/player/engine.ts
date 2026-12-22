// Everything that runs during a trainer session: sensors, the session clock, recording, DFA α1,
// the trainer target (with power match when pedals are connected), sounds and the screen wake lock.
// A plain class (browser only) that the player screen subscribes to; see usePlayer.ts.
import { logError } from "../data/errlog";
import { rampFailing, rampShouldEnd } from "@/lib/player/fitnessTests";
import type { ClickButton } from "@/lib/ble/click";
import { Click, type DeviceKind, type DeviceStatus, forgetSavedDevices, HeartRateStrap, PowerMeter, Trainer } from "@/lib/ble/devices";
import type { IndoorBikeData } from "@/lib/ble/protocol";
import { keepScreenOn, sessionService } from "@/lib/native";
import { type DfaLive, dfaLive } from "@/lib/physio/dfa";
import { newRecording, type Recording } from "@/lib/player/recording";
import {
  adjust as adjustSession,
  ergTarget,
  initialSession,
  type Mode,
  pause as pauseSession,
  recalibrate as recalibrateSession,
  type SessionState,
  setMode as setSessionMode,
  skip as skipSession,
  start as startSession,
  stepRemaining,
  tick,
} from "@/lib/player/session";
import { DEFAULT_SPRINT, readSprintConfig, type SprintConfig, type SprintPhase, sprintLevelOn, sprintPhase } from "@/lib/player/sprint";
import { deleteRecording, saveRecording } from "@/lib/player/store";
import type { PlayerWorkout } from "@/lib/player/timeline";
import { uploadRecording } from "./upload";

export type DeviceView = {
  status: DeviceStatus;
  name: string | null;
  error: string | null;
  detail: string | null;
  /** A device chosen in this session is there to try again («Ricollega» / «Riprova», no chooser). */
  retry: boolean;
  /** It was connected during this session and is not now: shown at the top of the player. */
  dropped: boolean;
  /** Connected, but the trainer refused the last target: the detail says why, in red. */
  warning: boolean;
};

export type PlayerView = {
  session: SessionState;
  /** Power averaged over the last 3 seconds (what the screen shows; the recording keeps every second). */
  power: number | null;
  hr: number | null;
  cadence: number | null;
  /** ERG target of this second (with the − / + adjustment). */
  target: number;
  levels: number[];
  dfa: DfaLive | null;
  /** Power actually ridden along the workout (position, watts). */
  trace: { pos: number; w: number }[];
  devices: Record<DeviceKind, DeviceView>;
  /** Trainer/pedal ratio applied to ERG when pedals are connected. */
  match: number | null;
  /** The trainer said no to the last target (ERG power or resistance; null: control held by another app), and why: shown under the target. */
  refused: { mode: "erg" | "resistance" | null; reason: string } | null;
  recording: boolean;
  finished: Recording | null;
  uploading: boolean;
  sound: boolean;
  /** Automatic sprints: the settings, where the session stands, and the best power of the sprint in progress. */
  sprint: SprintPhase & { cfg: SprintConfig; peak: number | null };
};

const FRESH_MS = 3000;
/** Seconds of the power average shown on screen. */
const POWER_AVG_SECS = 3;
/** After a stop (or the first pedal stroke) the ERG target climbs back over this many seconds, from SOFT_START_FROM of the target. */
const SOFT_START_SECS = 12;
const SOFT_START_FROM = 0.5;
const MATCH_WINDOW = 30;
/** Longest stall played back in one go (seconds); a longer one means the app was frozen and the clock restarts. */
const MAX_CATCH_UP = 1800;
/** Without beat-to-beat intervals for this long the series is broken: the DFA α1 starts over. */
const RR_GAP_MS = 10000;
/** Points of the ridden-power line over the whole profile (it is 1000 units wide). */
const TRACE_POINTS = 1000;
const SOUND_KEY = "mascoach-rulli-suoni";
const SPRINT_KEY = "mascoach-rulli-sprint";
const KINDS: DeviceKind[] = ["trainer", "hr", "power", "click"];

export class PlayerEngine {
  readonly trainer: Trainer;
  readonly hrStrap: HeartRateStrap;
  readonly pedals: PowerMeter;
  readonly click: Click;

  private session: SessionState = initialSession();
  private trainerData: IndoorBikeData | null = null;
  private trainerAt = 0;
  private pmPower: number | null = null;
  private pmCadence: number | null = null;
  private pmAt = 0;
  private pmCadenceAt = 0;
  private hr: number | null = null;
  private hrAt = 0;
  private rr: number[] = [];
  private rrAt = 0;
  private rec: Recording | null = null;
  private moving = false;
  private lastStep = 0;
  /** Guided ramp test: seconds in a row the athlete is failing the ramp (lib/player/fitnessTests.ts). */
  private rampFail = 0;
  private distance = 0;
  private trace: { pos: number; w: number }[] = [];
  /** The trace keeps one point per thousandth of the workout: the average of the seconds ridden in it. */
  private traceBucket = -1;
  private traceSum = 0;
  private traceN = 0;
  private dfa: DfaLive | null = null;
  /**
   * The top of the scale the session's resistance level is on. A trainer that brings its own scale (e.g. 10 steps
   * instead of 20) moves the level to the same place on it, so the ride does not start at half the resistance.
   */
  private levelsTop: number;
  private powerWindow: number[] = [];
  /** Epoch ms when the current soft start began (null = none in progress). */
  private softStartAt: number | null = null;
  private match = { t: [] as number[], p: [] as number[] };
  private ticks = 0;
  /** Epoch ms up to which the session clock has been played. */
  private lastAt = Date.now();
  private serviceOn = false;
  private sound = true;
  private sprintCfg: SprintConfig = DEFAULT_SPRINT;
  /** Where the sprints stood on the last second, to start the soft start when one ends and to reset the peak. */
  private sprintWas: SprintPhase["phase"] = "off";
  private sprintPeak: number | null = null;
  private finished: Recording | null = null;
  private uploading = false;

  private timer: ReturnType<typeof setInterval> | null = null;
  private audio: AudioContext | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private listeners = new Set<() => void>();
  private view: PlayerView;

  constructor(private readonly workout: PlayerWorkout) {
    const changed = () => {
      this.fitLevels();
      this.emit();
    };
    this.trainer = new Trainer(changed, (d) => {
      this.trainerData = d;
      this.trainerAt = Date.now();
    });
    this.trainer.onRefuse = (reason) => logError("Rulli", "Il rullo ha rifiutato un comando", { level: "avviso", detail: reason });
    this.levelsTop = this.trainer.levels.length - 1;
    this.hrStrap = new HeartRateStrap(changed, (hr, rr) => {
      this.hr = hr;
      this.hrAt = Date.now();
      if (rr.length) this.rrAt = Date.now();
      for (const ms of rr) {
        this.rr.push(ms);
        if (this.rec?.status === "recording") this.rec.rr.push({ t: Date.now(), ms });
      }
      if (this.rr.length > 1200) this.rr.splice(0, this.rr.length - 1200);
    });
    this.pedals = new PowerMeter(changed, (power, cadence) => {
      this.pmPower = power;
      this.pmAt = Date.now();
      if (cadence !== null) {
        this.pmCadence = cadence;
        this.pmCadenceAt = Date.now();
      }
    });
    this.click = new Click(changed, (b) => this.pressed(b));
    try {
      this.sound = localStorage.getItem(SOUND_KEY) !== "0";
    } catch {
      this.sound = true;
    }
    try {
      this.sprintCfg = readSprintConfig(localStorage.getItem(SPRINT_KEY));
    } catch {
      this.sprintCfg = DEFAULT_SPRINT;
    }
    // Manual management: what older versions remembered is cleared, and nothing connects when the player opens.
    forgetSavedDevices();
    this.view = this.compute();
  }

  private link(kind: DeviceKind) {
    return kind === "trainer" ? this.trainer : kind === "hr" ? this.hrStrap : kind === "click" ? this.click : this.pedals;
  }

  // ── Store interface (useSyncExternalStore) ──

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getView = () => this.view;

  private emit() {
    this.view = this.compute();
    for (const fn of this.listeners) fn();
  }

  // ── Readings ──

  private readings(now = Date.now()) {
    const trainerFresh = now - this.trainerAt < FRESH_MS;
    const pmFresh = this.pedals.status === "connected" && now - this.pmAt < FRESH_MS;
    const cadence =
      this.pedals.status === "connected" && now - this.pmCadenceAt < FRESH_MS
        ? this.pmCadence
        : trainerFresh
          ? (this.trainerData?.cadence ?? null)
          : null;
    return {
      power: pmFresh ? this.pmPower : trainerFresh ? (this.trainerData?.power ?? null) : null,
      trainerPower: trainerFresh ? (this.trainerData?.power ?? null) : null,
      speed: trainerFresh ? (this.trainerData?.speedKmh ?? null) : null,
      hr: now - this.hrAt < FRESH_MS ? this.hr : null,
      cadence: cadence === null ? null : Math.round(cadence),
    };
  }

  /** Average of the last seconds of power; the live reading when the window is empty. */
  private powerAvg(live: number | null): number | null {
    if (live === null) return null;
    const w = this.powerWindow;
    return w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : live;
  }

  /** ERG fraction of the target while the soft start lasts (1 when none). */
  private softFactor(now = Date.now()): number {
    if (this.softStartAt === null) return 1;
    const f = (now - this.softStartAt) / (SOFT_START_SECS * 1000);
    if (f >= 1) {
      this.softStartAt = null;
      return 1;
    }
    return SOFT_START_FROM + (1 - SOFT_START_FROM) * Math.max(0, f);
  }

  private matchFactor(): number | null {
    const sumT = this.match.t.reduce((s, v) => s + v, 0);
    const sumP = this.match.p.reduce((s, v) => s + v, 0);
    return this.match.p.length >= 10 && sumP > 0 ? Math.min(1.15, Math.max(0.85, sumT / sumP)) : null;
  }

  /** The trainer's levels arrived (on connection): the session's level goes to the same place on the new scale (6 of 20 → 3 of 10). */
  private fitLevels() {
    const top = this.trainer.levels.length - 1;
    if (top === this.levelsTop || top < 1) return;
    const level = this.levelsTop > 0 ? Math.round((this.session.level * top) / this.levelsTop) : 0;
    this.session = { ...this.session, level: Math.min(top, Math.max(0, level)) };
    this.levelsTop = top;
  }

  private deviceView(kind: DeviceKind): DeviceView {
    const l = this.link(kind);
    let detail: string | null = null;
    if (kind === "trainer" && l.status === "connected") {
      const t = this.trainer;
      detail = `${t.features?.power === false ? "senza ERG" : "ERG"} · ${t.levels.length - 1} livelli${t.resistanceAsGrade ? " in pendenza" : ""}`;
      const r = t.refused;
      if (r) detail = r.target ? `non accetta ${r.target.mode === "erg" ? "la potenza" : "la resistenza"}: ${r.reason}` : `controllo non concesso: ${r.reason}`;
    }
    if (kind === "hr" && l.status === "connected") detail = this.hrStrap.sendsRr ? "RR" : "solo FC";
    if (kind === "click" && l.status === "connected") {
      detail = this.click.left ? "è il sinistro, bloccato da Zwift: collega il destro" : this.click.battery !== null ? `batteria ${this.click.battery}%` : null;
    }
    if (l.status === "connecting") detail = l.reviving ? "si risveglia" : l.step;
    return {
      status: l.status,
      name: l.name,
      error: l.error,
      detail,
      retry: l.device !== null && (l.status === "off" || l.status === "lost"),
      dropped: l.wasConnected && l.status !== "connected" && !l.reviving,
      warning: l.status === "connected" && ((kind === "trainer" && this.trainer.refused !== null) || (kind === "click" && this.click.left)),
    };
  }

  private compute(): PlayerView {
    const r = this.readings();
    return {
      session: this.session,
      power: this.powerAvg(r.power),
      hr: r.hr,
      cadence: r.cadence,
      target: ergTarget(this.session, this.workout.steps),
      levels: this.trainer.levels,
      dfa: this.dfa,
      trace: this.trace,
      devices: { trainer: this.deviceView("trainer"), hr: this.deviceView("hr"), power: this.deviceView("power"), click: this.deviceView("click") },
      match: this.matchFactor(),
      refused: this.trainer.status === "connected" && this.trainer.refused ? { mode: this.trainer.refused.target?.mode ?? null, reason: this.trainer.refused.reason } : null,
      recording: this.rec?.status === "recording",
      finished: this.finished,
      uploading: this.uploading,
      sound: this.sound,
      sprint: { ...sprintPhase(this.session, this.workout.steps, this.sprintCfg), cfg: this.sprintCfg, peak: this.sprintPeak },
    };
  }

  // ── Lifecycle ──

  open() {
    this.lastAt = Date.now();
    this.timer = setInterval(() => this.step(), 1000);
    document.addEventListener("visibilitychange", this.keepAwake);
    window.addEventListener("beforeunload", this.warnUnload);
    keepScreenOn(true);
    void this.keepAwake();
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.keepAwake);
    window.removeEventListener("beforeunload", this.warnUnload);
    keepScreenOn(false);
    this.setService(false);
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
    for (const k of KINDS) this.link(k).disconnect();
    // Leaving the screen with a ride in progress must not strand it: close and upload what was ridden.
    const rec = this.rec;
    if (rec?.status === "recording") {
      if (rec.samples.length < 5) void deleteRecording(rec.id);
      else {
        const last = rec.pauses[rec.pauses.length - 1];
        if (last && last.to === null) last.to = rec.samples[rec.samples.length - 1].t;
        rec.status = "finished";
        void saveRecording(rec).then(() => uploadRecording(rec));
      }
    }
  }

  /** Screen wake lock of the browser (the app also sets the native flag, see keepScreenOn). Asked again if the system took it back. */
  private keepAwake = async () => {
    try {
      if (document.visibilityState !== "visible" || this.wakeLock) return;
      const lock = await navigator.wakeLock?.request("screen");
      if (!lock) return;
      this.wakeLock = lock;
      lock.addEventListener("release", () => {
        if (this.wakeLock === lock) this.wakeLock = null;
      });
    } catch {
      // Not allowed (battery saver…): nothing to do.
    }
  };

  /** Background service of the app while a ride is in progress. */
  private setService(on: boolean) {
    if (this.serviceOn === on) return;
    this.serviceOn = on;
    sessionService(on);
  }

  private warnUnload = (e: BeforeUnloadEvent) => {
    if (this.rec?.status === "recording") e.preventDefault();
  };

  // ── The session clock ──

  /**
   * Runs once a second, but counts the real time passed: when Android slows the page down (screen off, another app in
   * front) the timer fires late and the missed seconds are played back, so the workout and the recording stay on the clock.
   */
  private step() {
    const now = Date.now();
    let missed = Math.max(1, Math.round((now - this.lastAt) / 1000));
    if (missed > MAX_CATCH_UP) missed = MAX_CATCH_UP;
    this.lastAt = missed >= MAX_CATCH_UP ? now : this.lastAt + missed * 1000;

    const startedDone = this.session.status === "done";
    let lastRec: Recording | null = null;
    for (let i = 0; i < missed && this.session.status !== "done"; i++) {
      lastRec = this.tickOnce(now, now - (missed - 1 - i) * 1000, i === missed - 1) ?? lastRec;
    }

    // The service starts with the first pedal stroke and stays through pauses (a stop at a red light of the trainer…).
    if (this.moving) this.setService(true);
    else if (this.session.status === "done") this.setService(false);
    this.ticks++;
    if (this.ticks % 5 === 0) {
      // A strap that dropped or went quiet breaks the beat series: the old window would show (and record) a stale α1.
      if (this.hrStrap.status !== "connected" || now - this.rrAt > RR_GAP_MS) this.rr = [];
      this.dfa = this.rr.length ? dfaLive(this.rr) : null;
    }
    if (this.rec?.status === "recording" && this.ticks % 10 === 0) void saveRecording(this.rec);
    this.drive();
    this.emit();
    if (!startedDone && this.session.status === "done" && lastRec?.status === "recording") void this.finish();
  }

  /** One second of the session. `at` is when that second happened (earlier than `now` while catching up). */
  private tickOnce(now: number, at: number, live: boolean): Recording | null {
    const steps = this.workout.steps;
    const r = this.readings(now);
    const pedalling = r.cadence !== null ? r.cadence > 0 : (r.power ?? 0) > 15;
    const prev = this.session;
    let next = tick(prev, 1, pedalling, steps);
    // Ramp test: when the cadence (or the power) gives up for a few seconds the ramp is over and the cool-down starts.
    if (this.workout.test === "rampa" && live && next.status === "running" && steps[next.stepIndex]?.rampTest) {
      this.rampFail = rampFailing(this.rampFail, r.cadence, r.power, ergTarget(next, steps));
      if (rampShouldEnd(this.rampFail)) {
        this.rampFail = 0;
        while (next.status !== "done" && steps[next.stepIndex]?.rampTest) next = skipSession(next, 1, steps);
        this.beep(520, 600);
      }
    }

    const moving = next.status === "running" && !next.autoPaused;
    const sp = sprintPhase(next, steps, this.sprintCfg);
    if (live) {
      if (r.power !== null) this.powerWindow = [...this.powerWindow, r.power].slice(-POWER_AVG_SECS);
      else this.powerWindow = [];
    }
    // Soft start: when pedalling resumes after a stop (or begins), the trainer eases up to the target instead of jumping.
    if (moving && !this.moving && live) this.softStartAt = Date.now();
    if (!moving) this.softStartAt = null;
    // Recording starts with the first second actually ridden (pressing play alone does not start it).
    if (moving && !this.rec) this.rec = newRecording(this.workout.id, this.workout.name, at);
    const rec = this.rec;
    // A recalibrated session is marked (the lowest fraction used), see uploadRecording.
    if (rec?.status === "recording" && next.scale < 1) rec.scale = Math.min(rec.scale ?? 1, next.scale);
    if (rec?.status === "recording") {
      const last = rec.pauses[rec.pauses.length - 1];
      if (this.moving && !moving && next.status !== "done") rec.pauses.push({ from: at, to: null });
      if (!this.moving && moving && last && last.to === null) last.to = at;
      if (moving || (this.moving && next.status === "done")) {
        if (next.stepIndex !== this.lastStep && rec.samples.length) rec.laps.push(rec.samples.length);
        this.lastStep = next.stepIndex;
        this.distance += (r.speed ?? 0) / 3.6;
        // In resistance mode (also a sprint ridden in resistance) there is no ERG target to record.
        const ergNow = next.mode === "erg" && sp.phase !== "go" && !steps[next.stepIndex]?.free;
        rec.samples.push({ t: at, power: r.power, hr: r.hr, cadence: r.cadence, speed: r.speed, distance: this.distance, target: ergNow ? ergTarget(next, steps) : null, dfa: this.dfa?.alpha1 ?? null });
        this.addTrace(next.pos, r.power ?? 0);
      }
    }
    this.moving = moving;

    // Countdown to the next step (only for the current second: no burst of beeps after a delay).
    // Before a sprint the beeps are higher, and the step itself starts with a longer one.
    if (moving && live) {
      const left = Math.round(stepRemaining(next, steps));
      if (sp.phase === "warn") this.beep(sp.secs <= 1 ? 1320 : 880, 140);
      else if (next.stepIndex < steps.length - 1 && left >= 1 && left <= 3) this.beep(660, 90);
      if (next.stepIndex !== prev.stepIndex) this.beep(sp.phase === "go" ? 1200 : 990, sp.phase === "go" ? 400 : 250);
    }

    // Sprint bookkeeping: best power of the sprint in progress; ERG comes back softly when it ends.
    if (live) {
      if (sp.phase === "go") {
        if (this.sprintWas !== "go") this.sprintPeak = null;
        if (r.power !== null) this.sprintPeak = Math.max(this.sprintPeak ?? 0, r.power);
      } else if (this.sprintWas === "go") {
        this.softStartAt = Date.now();
      }
      this.sprintWas = sp.phase;
    }

    // Power match: trainer power / pedal power over the last 30 s of riding.
    if (live && this.pedals.status === "connected" && r.trainerPower && this.pmPower && r.trainerPower > 50 && this.pmPower > 50 && now - this.pmAt < FRESH_MS) {
      this.match.t.push(r.trainerPower);
      this.match.p.push(this.pmPower);
      if (this.match.t.length > MATCH_WINDOW) {
        this.match.t.shift();
        this.match.p.shift();
      }
    }

    this.session = next;
    return rec;
  }

  /**
   * The ridden-power line: one point per thousandth of the workout (the average of its seconds), so a long ride does not
   * redraw thousands of points every second. A step skipped back starts a new point where the line restarts.
   */
  private addTrace(pos: number, w: number) {
    const bucket = Math.min(TRACE_POINTS - 1, Math.floor((pos / Math.max(1, this.workout.totalSecs)) * TRACE_POINTS));
    const last = this.trace[this.trace.length - 1];
    if (bucket === this.traceBucket && last && pos >= last.pos) {
      this.traceSum += w;
      this.traceN++;
      this.trace = [...this.trace.slice(0, -1), { pos, w: Math.round(this.traceSum / this.traceN) }];
      return;
    }
    this.traceBucket = bucket;
    this.traceSum = w;
    this.traceN = 1;
    this.trace = [...this.trace, { pos, w }];
  }

  /** Sends the right target to the trainer for the current mode. */
  private drive() {
    if (this.trainer.status !== "connected") return;
    const s = this.session;
    const lv = this.trainer.levels;
    const top = lv.length - 1;
    // A sprint is ridden in resistance mode, at the level used last (the same place on this trainer's scale). The warning
    // before it is only a countdown: ERG holds the step in progress until the sprint starts (asked by the athlete, 3 Dec 2026).
    if (sprintPhase(s, this.workout.steps, this.sprintCfg).phase === "go") this.trainer.setTarget({ mode: "resistance", level: lv[sprintLevelOn(this.sprintCfg, top)] ?? 0 });
    // Guided tests: the all-out parts are ridden in resistance, at the level the athlete picks with − / +.
    else if (this.workout.steps[s.stepIndex]?.free) this.trainer.setTarget({ mode: "resistance", level: lv[Math.min(top, s.level)] ?? 0 });
    else if (s.mode === "erg") this.trainer.setTarget({ mode: "erg", watts: Math.round(ergTarget(s, this.workout.steps) * (this.matchFactor() ?? 1) * this.softFactor()) });
    else this.trainer.setTarget({ mode: "resistance", level: lv[Math.min(top, s.level)] ?? 0 });
  }

  private beep(freq: number, ms: number) {
    if (!this.sound) return;
    try {
      const ctx = this.audio ?? (this.audio = new AudioContext());
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.15;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + ms / 1000);
      navigator.vibrate?.(ms);
    } catch {
      // No audio: the countdown is still on screen.
    }
  }

  /** Audio can only start from a tap: prepare it on the first button pressed. */
  private unlockAudio() {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      this.audio = null;
    }
  }

  private act(fn: (s: SessionState) => SessionState) {
    this.session = fn(this.session);
    this.drive();
    this.emit();
  }

  // ── Actions from the screen ──

  /**
   * «Collega» opens the chooser; after a drop or a failed attempt «Ricollega» / «Riprova» tries the device of this
   * session again without it. Always on a tap: nothing connects or reconnects by itself.
   */
  connect(kind: DeviceKind) {
    this.unlockAudio();
    const l = this.link(kind);
    if (l.device && (l.status === "off" || l.status === "lost")) void l.retry();
    else if (l.status === "off") void l.choose(false);
  }

  /** Always opens the chooser (another device than this session's); `any` lists every nearby device. */
  choose(kind: DeviceKind, any = false) {
    this.unlockAudio();
    void this.link(kind).choose(any);
  }

  disconnect(kind: DeviceKind) {
    this.link(kind).disconnect();
    // Pedals taken off on purpose: ERG stops using the trainer/pedal ratio measured with them (a drop keeps it).
    if (kind === "power") this.match = { t: [], p: [] };
  }

  /**
   * A button of the Zwift Click does what the same command does on screen: + and B are + and −, A start and pause,
   * Y the next step, Z ERG or resistance (not in a sprint or in the all-out parts of a test, always in resistance).
   */
  private pressed(b: ClickButton) {
    const s = this.session;
    if (s.status === "done") return;
    if (b === "plus") this.adjust(1);
    else if (b === "b") this.adjust(-1);
    else if (b === "a") this.play();
    else if (b === "y") this.skip(1);
    else if (sprintPhase(s, this.workout.steps, this.sprintCfg).phase === "off" && !this.workout.steps[s.stepIndex]?.free) this.setMode(s.mode === "erg" ? "resistance" : "erg");
  }

  play() {
    this.unlockAudio();
    this.act((s) => (s.status === "running" ? pauseSession(s) : startSession(s)));
  }

  skip(dir: 1 | -1) {
    this.act((s) => skipSession(s, dir, this.workout.steps));
    // Skipping past the last step ends the ride as reaching the end does (before, the closing sheet said
    // «troppo breve» and the ride was only saved when the player closed).
    if (this.session.status === "done") void this.finish();
  }

  adjust(dir: 1 | -1) {
    // During a sprint (or its warning) − / + move the sprint's resistance level, which is kept for the next one.
    if (sprintPhase(this.session, this.workout.steps, this.sprintCfg).phase !== "off") {
      const top = this.trainer.levels.length - 1;
      this.setSprint({ level: Math.min(top, Math.max(0, sprintLevelOn(this.sprintCfg, top) + dir)) });
      return;
    }
    // In the all-out parts of a test − / + change the resistance, whatever the mode of the session.
    if (this.workout.steps[this.session.stepIndex]?.free) {
      this.act((s) => ({ ...adjustSession({ ...s, mode: "resistance" }, dir, this.trainer.levels.length, this.workout.steps), mode: s.mode }));
      return;
    }
    this.act((s) => adjustSession(s, dir, this.trainer.levels.length, this.workout.steps));
  }

  /** "Ricalibra": the rest of the session at a fraction of the plan (1 = as planned). */
  recalibrate(scale: number) {
    this.act((s) => recalibrateSession(s, scale));
  }

  /** Changes the sprint settings and keeps them on the device. A level is a position on this trainer's scale, saved with it. */
  setSprint(patch: Partial<SprintConfig>) {
    const scale = patch.level !== undefined ? { levels: this.trainer.levels.length - 1 } : {};
    this.sprintCfg = { ...this.sprintCfg, ...patch, ...scale };
    try {
      localStorage.setItem(SPRINT_KEY, JSON.stringify(this.sprintCfg));
    } catch {
      // Not remembered.
    }
    this.drive();
    this.emit();
  }

  setMode(mode: Mode) {
    this.act((s) => setSessionMode(s, mode));
  }

  toggleSound() {
    this.sound = !this.sound;
    try {
      localStorage.setItem(SOUND_KEY, this.sound ? "1" : "0");
    } catch {
      // Not remembered.
    }
    this.emit();
  }

  /** Ends the session: saved on the device, then uploaded to Intervals.icu. Too short sessions are dropped. */
  async finish(): Promise<void> {
    const rec = this.rec;
    this.session = { ...this.session, status: "done" };
    if (!rec || rec.status !== "recording" || rec.samples.length < 5) {
      if (rec && rec.status === "recording") await deleteRecording(rec.id);
      if (rec?.status === "recording") this.rec = null;
      this.emit();
      return;
    }
    const last = rec.pauses[rec.pauses.length - 1];
    if (last && last.to === null) last.to = Date.now();
    rec.status = "finished";
    await saveRecording(rec);
    this.finished = { ...rec };
    this.uploading = true;
    this.emit();
    await this.upload(rec);
  }

  private async upload(rec: Recording) {
    this.uploading = true;
    this.emit();
    const done = await uploadRecording(rec);
    this.rec = done;
    this.finished = done;
    this.uploading = false;
    this.emit();
  }

  retryUpload() {
    if (this.rec && this.rec.status === "finished") void this.upload(this.rec);
  }

  /** The finished (or current) session, for the FIT download. */
  recording(): Recording | null {
    return this.rec;
  }

  async discard() {
    if (this.rec) await deleteRecording(this.rec.id);
    this.rec = null;
    this.finished = null;
    this.emit();
  }
}
