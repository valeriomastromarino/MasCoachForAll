"use client";

// The result of a guided FTP test at the end of the session (1 December 2026, «Test FTP guidato», step 3 of the preview):
// the FTP measured with its range, what it is based on, what changes, and «Aggiorna la FTP su Intervals» (the only write,
// and only with the button). The outdoor FTP keeps the gap the athlete had between road and trainer.
import { useMemo, useState } from "react";
import { newFtps, type TestKind, testOutcome } from "@/lib/player/fitnessTests";
import type { Recording } from "@/lib/player/recording";
import { logError } from "../data/errlog";
import { refreshDashboard, useDashboard } from "../data/remote";
import { apiFetch } from "../data/transport";

const pct = (ftp: number, lo: number, hi: number) => `${Math.round(ftp * lo)}–${Math.round(ftp * hi)} W`;

export function TestResultCard({ kind, rec, ftp }: { kind: TestKind; rec: Recording; ftp: number }) {
  const { data } = useDashboard();
  const athlete = data?.athlete ?? null;
  const o = useMemo(() => testOutcome(kind, rec, ftp, athlete?.maxHr ?? null), [kind, rec, ftp, athlete?.maxHr]);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "kept" | "error">("idle");
  const [err, setErr] = useState("");

  if (!o.ok) {
    return (
      <div className="mt-4 rounded-xl px-3 py-2.5 text-sm" style={{ background: "var(--warning-bg)", color: "var(--warning-ink)" }}>
        <b>Nessuna stima dal test.</b> {o.why}
      </div>
    );
  }
  const indoorNow = athlete?.indoorFtp ?? ftp;
  const outdoorNow = athlete?.ftp ?? null;
  const next = newFtps(o.ftp, indoorNow, outdoorNow);
  const diff = o.ftp - indoorNow;
  // Where the bar sits: from 15% under to 15% over the current FTP.
  const lo = indoorNow * 0.85;
  const span = indoorNow * 0.3;
  const at = (w: number) => `${Math.min(100, Math.max(0, ((w - lo) / span) * 100))}%`;

  const save = async () => {
    setState("busy");
    try {
      const res = await apiFetch("/api/athlete/ftp", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ftp: next.outdoor, indoorFtp: next.indoor }) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      setState("saved");
      refreshDashboard();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      logError("Intervals", "La FTP nuova non è stata salvata", { detail: msg });
      setErr(msg);
      setState("error");
    }
  };

  return (
    <section className="mt-4 rounded-2xl p-4" style={{ background: "var(--neutral-bg)" }} aria-label="Risultato del test">
      <div className="text-xs text-muted">Risultato del test{o.map ? ` · MAP ${o.map} W` : o.cp ? ` · W′ ${String(o.wPrimeKj).replace(".", ",")} kJ` : ""}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-2">
        <span className="num text-[28px] font-bold leading-none">{o.ftp}</span>
        <span className="text-sm text-muted">W FTP rulli</span>
        <span
          className="num rounded-full px-2 py-0.5 text-xs font-semibold"
          style={diff > 0 ? { background: "var(--good-bg)", color: "var(--good-ink)" } : diff < 0 ? { background: "var(--critical-bg)", color: "var(--critical-ink)" } : { background: "var(--surface)", color: "var(--muted)" }}
        >
          {diff > 0 ? "+" : diff < 0 ? "−" : "±"}
          {Math.abs(diff)} W
        </span>
      </div>
      {/* The probable range, with the FTP of today as a thin mark. */}
      <div className="relative mx-1 mb-6 mt-4 h-8" aria-hidden>
        <div className="absolute inset-x-0 top-[14px] h-1 rounded" style={{ background: "var(--border)" }} />
        <div className="absolute top-[10px] h-3 rounded-md" style={{ left: at(o.low), width: `calc(${at(o.high)} - ${at(o.low)})`, background: "var(--accent-bg)", border: "1px solid var(--accent-ink)" }} />
        <div className="absolute top-[8px] h-4 w-0.5" style={{ left: at(indoorNow), background: "var(--faint)" }} />
        <div className="absolute top-[3px] h-7 w-[3px] rounded" style={{ left: at(o.ftp), background: "var(--brand)" }} />
        <span className="absolute top-8 -translate-x-1/2 text-[11px] text-faint" style={{ left: at(o.low) }}>
          {o.low}
        </span>
        <span className="absolute top-8 -translate-x-1/2 text-[11px] text-faint" style={{ left: at(o.high) }}>
          {o.high}
        </span>
      </div>
      <ul className="space-y-1 text-[13px] text-muted">
        {o.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
        <li>Valore probabile fra {o.low} e {o.high} W; la tacca grigia è la FTP di oggi ({indoorNow} W).</li>
      </ul>
      <div className="mt-3 rounded-xl p-3 text-[13px]" style={{ background: "var(--surface)" }}>
        <b>Se aggiorni</b>
        <br />
        Rulli {indoorNow} → <b>{next.indoor} W</b>
        {outdoorNow ? (
          <>
            , strada {outdoorNow} → <b>{next.outdoor} W</b>
          </>
        ) : null}
        <br />
        Sweet spot {pct(indoorNow, 0.88, 0.94)} → {pct(next.indoor, 0.88, 0.94)} sui rulli
        <br />
        Le sedute in programma usano da sole la FTP nuova (Intervals le calcola in percentuale).
      </div>
      {state === "saved" ? (
        <p className="mt-3 rounded-xl px-3 py-2 text-sm" style={{ background: "var(--good-bg)", color: "var(--good-ink)" }} role="status">
          FTP aggiornata su Intervals: rulli {next.indoor} W{outdoorNow ? `, strada ${next.outdoor} W` : ""}.
        </p>
      ) : state === "kept" ? (
        <p className="mt-3 text-sm text-muted" role="status">
          Tieni {indoorNow} W. Il test resta nell&apos;uscita su Intervals.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2">
          <button type="button" disabled={state === "busy" || diff === 0} onClick={save} className="press min-h-12 rounded-full text-sm font-semibold disabled:opacity-50" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
            {state === "busy" ? "Aggiorno…" : "Aggiorna la FTP su Intervals"}
          </button>
          <button type="button" onClick={() => setState("kept")} className="press min-h-11 rounded-full border text-sm font-semibold" style={{ borderColor: "var(--border)", color: "var(--accent-ink)" }}>
            Tieni {indoorNow} W
          </button>
          {state === "error" && (
            <p className="text-xs" style={{ color: "var(--critical-ink)" }} role="alert">
              Non salvata: {err}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
