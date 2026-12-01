"use client";

// A page that breaks shows «Questa pagina non si è aperta» with Riprova, instead of a blank screen, and the error goes to the
// log (components/data/errlog.ts). The rest of the app keeps working. One boundary per page: `name` says which one in the log.
import Link from "next/link";
import { Component } from "react";
import { logError } from "../data/errlog";

type Props = { name: string; children: React.ReactNode };
type State = { failed: boolean; tries: number };

export class PageBoundary extends Component<Props, State> {
  state: State = { failed: false, tries: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    logError("Pagina", `La pagina ${this.props.name} si è chiusa`, { error });
  }

  render() {
    if (!this.state.failed) return <div key={this.state.tries} className="contents">{this.props.children}</div>;
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-6">
        <div className="card p-6 text-center" role="alert">
          <div aria-hidden className="text-3xl" style={{ color: "var(--warning-ink)" }}>
            ⚠︎
          </div>
          <h2 className="mt-2 font-semibold">Questa pagina non si è aperta</h2>
          <p className="mt-2 text-sm text-muted">Il resto dell&apos;app funziona. L&apos;errore è nel registro (Impostazioni → Diagnostica): si vede la prossima volta che si lavora sull&apos;app.</p>
          <button
            type="button"
            className="press mt-4 flex min-h-11 w-full items-center justify-center rounded-full text-sm font-semibold"
            style={{ background: "var(--brand)", color: "var(--on-brand)" }}
            onClick={() => this.setState((s) => ({ failed: false, tries: s.tries + 1 }))}
          >
            Riprova
          </button>
          <Link href="/" onClick={() => this.setState((s) => ({ failed: false, tries: s.tries + 1 }))} className="press mt-2 flex min-h-11 w-full items-center justify-center rounded-full border text-sm font-semibold" style={{ borderColor: "var(--border)", color: "var(--accent-ink)" }}>
            Torna a Oggi
          </Link>
        </div>
      </div>
    );
  }
}
