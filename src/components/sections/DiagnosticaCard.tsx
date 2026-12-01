"use client";

// Impostazioni → Diagnostica (1 December 2026): what went wrong lately on this device, the switch of the copy on Intervals,
// «Copia il registro» for a coding session and «Svuota». Usually it only says that all is well.
import { useEffect, useState, useSyncExternalStore } from "react";
import { type ErrEntry, formatLog, recentCount } from "@/lib/errlog";
import { appVersion, clearLog, cloudCopyOn, deviceName, sendNow, setCloudCopy, useErrLog } from "../data/errlog";

const noSubscribe = () => () => {};
const SHOWN = 5;

const LEVEL: Record<ErrEntry["level"], { label: string; bg: string; ink: string }> = {
  errore: { label: "errore", bg: "var(--critical-bg)", ink: "var(--critical-ink)" },
  avviso: { label: "avviso", bg: "var(--warning-bg)", ink: "var(--warning-ink)" },
  risolto: { label: "risolto", bg: "var(--good-bg)", ink: "var(--good-ink)" },
};

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  const hm = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `oggi ${hm}`;
  if (d.toDateString() === y.toDateString()) return `ieri ${hm}`;
  return `${d.toLocaleDateString("it-IT", { day: "numeric", month: "short" })} ${hm}`;
}

export function DiagnosticaCard() {
  const log = useErrLog();
  const storedOn = useSyncExternalStore(noSubscribe, cloudCopyOn, () => false);
  const [picked, setPicked] = useState<boolean | null>(null);
  const on = picked ?? storedOn;
  const [version, setVersion] = useState("");
  const [all, setAll] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void appVersion().then(setVersion);
  }, []);
  const now = useSyncExternalStore(noSubscribe, () => new Date().toISOString().slice(0, 13), () => "");
  const { errors, warnings } = now ? recentCount(log, new Date().toISOString()) : { errors: 0, warnings: 0 };
  const open = errors + warnings;
  const shown = all ? log : log.slice(0, SHOWN);

  const copy = async () => {
    const text = formatLog(log, { version, device: deviceName(), savedAt: new Date().toISOString() });
    try {
      await navigator.clipboard.writeText(text);
      setNote("Registro copiato: incollalo nella chat con Claude.");
    } catch {
      setNote("Non riesco a copiare: con la copia su Intervals accesa Claude lo legge da lì.");
    }
  };

  return (
    <section className="card max-w-xl p-5" aria-labelledby="diagnostica-titolo">
      <div className="flex items-center justify-between gap-3">
        <h3 id="diagnostica-titolo" className="text-sm font-medium">
          Diagnostica
        </h3>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={open ? (errors ? { background: LEVEL.errore.bg, color: LEVEL.errore.ink } : { background: LEVEL.avviso.bg, color: LEVEL.avviso.ink }) : { background: LEVEL.risolto.bg, color: LEVEL.risolto.ink }}
        >
          {open ? `${open} ${open === 1 ? (errors ? "errore" : "avviso") : errors ? "problemi" : "avvisi"} in 7 giorni` : "tutto a posto"}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted">
        Versione {version || "…"} · {deviceName()}. Qui finisce quello che va storto (Intervals che non risponde, il rullo che rifiuta un comando, Strava, una pagina che si chiude): mai chiavi, password, posizione o chat.
      </p>

      {log.length > 0 ? (
        <ul className="mt-3">
          {shown.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex items-start gap-3 border-t py-2.5 first:border-t-0" style={{ borderColor: "var(--border)" }}>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">
                  {e.message}
                  {e.count > 1 && <span className="text-muted"> ×{e.count}</span>}
                </div>
                <div className="text-xs text-muted">
                  {when(e.at)} · {e.area}
                  {e.detail ? ` · ${e.detail.split("\n")[0]}` : ""}
                </div>
              </div>
              <span className="flex-none rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: LEVEL[e.level].bg, color: LEVEL[e.level].ink }}>
                {LEVEL[e.level].label}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">Nessun problema registrato su questo dispositivo.</p>
      )}
      {log.length > SHOWN && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mt-1 min-h-11 text-sm" style={{ color: "var(--accent-ink)" }}>
          {all ? "Mostra meno" : `Mostra tutti (${log.length})`}
        </button>
      )}

      <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 border-t pt-2 text-sm" style={{ borderColor: "var(--border)" }}>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setCloudCopy(e.target.checked);
            setPicked(e.target.checked);
          }}
          className="h-5 w-5 accent-[var(--brand)]"
        />
        <span>
          Copia su Intervals
          <span className="block text-xs text-muted">Una nota del 4 gennaio 2000 con gli ultimi 200 eventi, così Claude la legge senza che tu debba descrivere il problema.</span>
        </span>
      </label>

      <div className="mt-3 grid grid-cols-1 gap-2">
        <button type="button" onClick={copy} disabled={!log.length} className="press min-h-11 rounded-full text-sm font-semibold disabled:opacity-50" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}>
          Copia il registro per Claude
        </button>
        {on && log.length > 0 && (
          <button
            type="button"
            onClick={async () => setNote((await sendNow()) ? "Copia su Intervals aggiornata." : "Intervals non ha preso la copia: riprovo alla prossima novità.")}
            className="press min-h-11 rounded-full border text-sm font-semibold"
            style={{ borderColor: "var(--border)", color: "var(--accent-ink)" }}
          >
            Manda ora la copia su Intervals
          </button>
        )}
        <button
          type="button"
          disabled={!log.length}
          onClick={() => {
            if (window.confirm("Svuotare il registro di questo dispositivo?")) {
              clearLog();
              setNote("Registro svuotato.");
            }
          }}
          className="press min-h-11 rounded-full border text-sm disabled:opacity-50"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          Svuota il registro
        </button>
      </div>
      {note && (
        <p role="status" className="mt-2 text-xs text-muted">
          {note}
        </p>
      )}
    </section>
  );
}
