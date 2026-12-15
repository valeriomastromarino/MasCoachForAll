"use client";

// Where «Chiedi a Claude» goes: the athlete's Claude Project (coach prompt + MasCoach connector), or a new chat when none is saved.
import { useState, useSyncExternalStore } from "react";
import { CLAUDE_PROJECT_EVENT, cleanProjectUrl, loadClaudeProject, saveClaudeProject } from "@/lib/coach/askClaude";

const subscribe = (fn: () => void) => {
  window.addEventListener(CLAUDE_PROJECT_EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(CLAUDE_PROJECT_EVENT, fn);
    window.removeEventListener("storage", fn);
  };
};

export function ClaudeProjectCard() {
  const saved = useSyncExternalStore(subscribe, loadClaudeProject, () => null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card max-w-xl p-5">
      <h3 className="text-sm font-medium">Chiedi a Claude (abbonamento)</h3>
      <p className="mt-0.5 text-xs text-muted">
        Il pulsante «Chiedi a Claude» della chat apre Claude con il tuo abbonamento, senza chiave API: legge i tuoi dati con il connettore MasCoach.
        {saved
          ? " Apre il tuo Progetto (con le istruzioni del coach) e la domanda resta copiata, da incollare."
          : " Senza Progetto apre una chat nuova con la domanda già scritta. Per usare le istruzioni del coach incolla qui l'indirizzo del Progetto (claude.ai/project/…)."}
      </p>
      {saved ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{saved.replace("https://", "")}</span>
          <button type="button" onClick={() => saveClaudeProject(null)} className="h-9 shrink-0 rounded-full px-4 text-xs leading-none" style={{ border: "1px solid var(--border)" }}>
            Togli
          </button>
        </div>
      ) : (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const url = cleanProjectUrl(text);
            if (!url) {
              setError("Non è l'indirizzo di un Progetto: apri il Progetto su claude.ai e copia l'indirizzo dalla barra (https://claude.ai/project/…).");
              return;
            }
            setError(null);
            setText("");
            saveClaudeProject(url);
          }}
        >
          <label htmlFor="claude-project" className="sr-only">
            Indirizzo del Progetto Claude
          </label>
          <input
            id="claude-project"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://claude.ai/project/…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-xl bg-transparent px-3 text-sm"
            style={{ border: "1px solid var(--border)" }}
          />
          <button type="submit" disabled={!text.trim()} className="h-11 shrink-0 rounded-full px-4 text-sm font-medium leading-none disabled:opacity-50" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
            Salva
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs" style={{ color: "var(--critical-ink)" }}>
          {error}
        </p>
      )}
    </section>
  );
}
