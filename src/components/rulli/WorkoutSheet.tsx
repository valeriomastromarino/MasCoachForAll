"use client";

// «Tocchi una seduta»: the sheet between the library and the player. Profile, minutes, TSS and the main work in watts,
// time per zone, why it suits today (or not), «Pedala adesso» and «Metti nel Piano» on another day (written on Intervals,
// so MasCoach sees it too).
import { IconHeart, IconHeartFilled, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { addDays, todayIso } from "@/lib/dates";
import { guardBack } from "@/lib/native";
import { libraryPlayerId } from "@/lib/player/load";
import { CLASS_SAY, HARD } from "@/lib/training/classify";
import type { WorkoutBlock } from "@/lib/workout";
import { useDashboard } from "../data/remote";
import { apiFetch } from "../data/transport";
import { fmtWeekday } from "../format";
import { MiniProfile } from "../player/RulliHome";
import { shortDuration } from "../player/Player";
import { navigate } from "./nav";
import { categoryOf, type Item, reloadWeek, toggleFavourite, useFavourites } from "./data";
import { fmtMins, shortName, SourceTag } from "./parts";

/** The main work of a workout: «4×8' · 270 W», from its longest group of equal blocks above Z2. */
export function mainWork(blocks: WorkoutBlock[], ftp: number | null): string | null {
  const groups = new Map<string, { secs: number; pct: number; n: number }>();
  for (const b of blocks) {
    const pct = b.pct;
    if (pct == null || pct < 0.76 || b.free) continue;
    const k = `${b.secs}|${Math.round(pct * 100)}`;
    const g = groups.get(k) ?? { secs: b.secs, pct, n: 0 };
    g.n++;
    groups.set(k, g);
  }
  const best = [...groups.values()].sort((a, b) => b.n * b.secs - a.n * a.secs)[0];
  if (!best) return null;
  const power = ftp ? `${Math.round((best.pct * ftp) / 5) * 5} W` : `${Math.round(best.pct * 100)}%`;
  return `${best.n > 1 ? `${best.n}×` : ""}${shortDuration(best.secs)} · ${power}`;
}

function ZoneTime({ blocks }: { blocks: WorkoutBlock[] }) {
  const secs = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const b of blocks) secs[Math.min(7, Math.max(1, b.zone))] += b.secs;
  const total = secs.reduce((s, x) => s + x, 0) || 1;
  return (
    <div>
      <div className="mb-1 text-[13px] text-muted">Tempo per zona</div>
      <div className="flex h-3 gap-px overflow-hidden rounded-full" role="img" aria-label={secs.map((s, z) => (s ? `Z${z} ${Math.round((s / total) * 100)}%` : "")).filter(Boolean).join(", ")}>
        {secs.map((s, z) => (s ? <i key={z} className="block" style={{ flex: s, background: `var(--z${z})` }} /> : null))}
      </div>
    </div>
  );
}

function Why({ it }: { it: Item }) {
  const { data } = useDashboard();
  const level = data?.status.readiness.level;
  const hard = HARD.includes(it.c.cls) || it.c.quality;
  let text: string;
  let tone: "good" | "warning" | "critical" | null = null;
  if (level === "rosso") {
    text = "Oggi sei rosso: MasCoach consiglia riposo o un recupero breve.";
    tone = "critical";
  } else if (level === "giallo" && hard) {
    text = `Oggi sei giallo: una seduta di ${CLASS_SAY[it.c.cls]} è troppo. Meglio una Z2 o un recupero.`;
    tone = "warning";
  } else if (level === "verde") {
    text = hard ? `Va bene oggi: sei verde.` : "Va bene oggi.";
    tone = "good";
  } else text = "";
  const desc = (it.w.description ?? "").split(/\n\s*\n|Piani RCA —/)[0].trim();
  if (!text && !desc) return null;
  return (
    <div className="rounded-xl px-3 py-2.5 text-sm" style={{ background: tone ? `var(--${tone}-bg)` : "var(--neutral-bg)" }}>
      {text && <div className="font-medium" style={tone ? { color: `var(--${tone}-ink)` } : undefined}>{text}</div>}
      {desc && <p className={`line-clamp-4 text-muted ${text ? "mt-1" : ""}`}>{desc}</p>}
    </div>
  );
}

/** «Metti nel Piano»: today and the next six days; the event goes on Intervals as a trainer session. */
function PlanDay({ it }: { it: Item }) {
  const today = todayIso();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const [state, setState] = useState<{ busy?: string; done?: { day: string; id: string }; error?: string }>({});
  const put = async (day: string) => {
    setState({ busy: day });
    try {
      const res = await apiFetch("/api/calendar/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workoutId: it.w.id, date: day, indoor: true }) });
      const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      setState({ done: { day, id: json.id ?? "" } });
      reloadWeek();
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  const undo = async (id: string) => {
    setState({ busy: "undo" });
    const res = await apiFetch(`/api/calendar/events/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    setState(res?.ok ? {} : { error: "Non sono riuscito a toglierla: toglila dal calendario di MasCoach." });
    reloadWeek();
  };
  if (state.done) {
    const { day, id } = state.done;
    return (
      <div className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm" style={{ background: "var(--good-bg)", color: "var(--good-ink)" }} role="status">
        <span className="flex-1 font-medium">Nel Piano {day === today ? "di oggi" : `di ${fmtWeekday(day).toLowerCase()}`}: MasCoach la vede.</span>
        {id && (
          <button type="button" className="min-h-11 px-2 underline underline-offset-2" onClick={() => void undo(id)}>
            Annulla
          </button>
        )}
      </div>
    );
  }
  return (
    <div>
      <div className="mb-1.5 text-[13px] text-muted">In che giorno?</div>
      <div className="grid grid-cols-4 gap-1.5">
        {days.map((d, i) => (
          <button
            key={d}
            type="button"
            disabled={!!state.busy}
            onClick={() => void put(d)}
            className="min-h-11 rounded-xl px-1 text-[13px] font-medium disabled:opacity-50"
            style={{ background: "var(--neutral-bg)" }}
          >
            {state.busy === d ? "…" : i === 0 ? "Oggi" : i === 1 ? "Domani" : fmtWeekday(d).replace(/ \S+$/, "")}
          </button>
        ))}
      </div>
      {state.error && <p className="mt-1.5 text-sm" style={{ color: "var(--critical-ink)" }}>{state.error}</p>}
    </div>
  );
}

export function WorkoutSheet({ it, ftp, onClose }: { it: Item; ftp: number | null; onClose: () => void }) {
  const favs = useFavourites();
  const fav = favs.has(it.w.id);
  const [plan, setPlan] = useState(false);
  const cat = categoryOf(it.c.cls);
  const work = mainWork(it.w.blocks, ftp);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.focus();
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    const unguard = guardBack(() => (onClose(), true));
    return () => {
      window.removeEventListener("keydown", close);
      unguard();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" style={{ background: "rgba(10, 12, 20, 0.55)" }} onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={shortName(it.w.name)}
        className="flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 outline-none"
        style={{ background: "var(--surface)", boxShadow: "var(--tip-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full" style={{ background: "var(--border)" }} aria-hidden />
        <div className="flex items-center gap-2">
          {cat && (
            <span className="inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[13px] font-semibold" style={{ background: "var(--neutral-bg)" }}>
              <i className="block h-3 w-3 rounded-sm" style={{ background: cat.color }} aria-hidden />
              {cat.label}
            </span>
          )}
          <SourceTag src={it.src} />
          <span className="flex-1" />
          <button
            type="button"
            aria-pressed={fav}
            aria-label={fav ? "Togli dalle preferite" : "Aggiungi alle preferite"}
            onClick={() => toggleFavourite(it.w.id)}
            className="flex h-11 w-11 items-center justify-center rounded-full"
            style={{ color: fav ? "var(--critical-ink)" : "var(--muted)" }}
          >
            {fav ? <IconHeartFilled size={22} aria-hidden /> : <IconHeart size={22} aria-hidden />}
          </button>
        </div>
        <h2 className="text-[21px] font-bold leading-tight">{it.w.name}</h2>
        <div className="rounded-2xl px-2 pt-2.5" style={{ background: "var(--neutral-bg)" }}>
          <MiniProfile blocks={it.w.blocks} height={66} />
        </div>
        <div className="num flex justify-around text-base font-semibold">
          <span>{fmtMins(it.mins)}</span>
          <span>TSS {it.tss}</span>
          {work && <span>{work}</span>}
        </div>
        <ZoneTime blocks={it.w.blocks} />
        <Why it={it} />
        <button
          type="button"
          onClick={() => navigate(`/pedala/${libraryPlayerId(it.w.id)}`)}
          className="flex min-h-14 shrink-0 items-center justify-center gap-2 rounded-2xl text-base font-semibold"
          style={{ background: "var(--brand)", color: "var(--on-brand)" }}
        >
          <IconPlayerPlayFilled size={20} aria-hidden /> Pedala adesso
        </button>
        {plan ? (
          <PlanDay it={it} />
        ) : (
          <button type="button" onClick={() => setPlan(true)} className="min-h-11 shrink-0 rounded-2xl text-sm font-medium" style={{ background: "var(--neutral-bg)" }}>
            Metti nel Piano di un altro giorno
          </button>
        )}
      </div>
    </div>
  );
}
