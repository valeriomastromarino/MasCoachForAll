// MasCoach Rulli as a single file: the Intervals key on first start (or the demo), then the app.
import { useState } from "react";
import { RulliApp } from "@/components/rulli/RulliApp";
import { apiKey } from "@/lib/intervals/credentials.browser";
import { IntervalsKeyCard, IntervalsKeyStep } from "../standalone/IntervalsKey";

const DEMO_KEY = "mascoach-rulli-demo";

function KeyGate({ onDone }: { onDone: () => void }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-8">
      <h1 className="mb-1 text-2xl font-bold">MasCoach Rulli</h1>
      <p className="mb-5 text-sm text-muted">Il player dei rulli, con le sedute di MasCoach e tutta la tua libreria di Intervals.icu.</p>
      <section className="rounded-[20px] p-5" style={{ background: "var(--surface)", boxShadow: "var(--card-shadow)" }}>
        <IntervalsKeyStep onSaved={onDone} />
      </section>
      <button
        type="button"
        className="mt-4 min-h-11 text-sm text-muted underline underline-offset-2"
        onClick={() => {
          localStorage.setItem(DEMO_KEY, "1");
          onDone();
        }}
      >
        Prima guarda con i dati demo
      </button>
    </div>
  );
}

export function App() {
  const [, setTick] = useState(0);
  const ready = !!apiKey() || localStorage.getItem(DEMO_KEY) === "1";
  if (!ready) return <KeyGate onDone={() => setTick((t) => t + 1)} />;
  return (
    <RulliApp
      header={
        !apiKey() && (
          <div className="mx-auto w-full max-w-md px-4 pb-2">
            <a href="#/profilo" className="block rounded-xl px-4 py-2.5 text-sm" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}>
              Stai vedendo dati demo. <b className="font-semibold">Collega il tuo Intervals.icu →</b>
            </a>
          </div>
        )
      }
      profileExtra={<IntervalsKeyCard />}
    />
  );
}
