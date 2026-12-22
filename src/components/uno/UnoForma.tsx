"use client";

// Forma of the single app (preview A): how the body is, on one page. The full charts are one tap away (Analisi).
import Link from "next/link";
import { IconChevronRight } from "@tabler/icons-react";
import type { DashboardData } from "@/lib/dashboard";
import { fmt } from "../format";
import { RecentRides } from "../sections/parts";
import { PageTitle, SectionPage } from "../sections/SectionPage";
import { Tile } from "../sections/OggiCompact";
import { Verdict } from "./UnoOggi";

const NIGHTS = 14;

/** The last 14 nights against the athlete's own normal range (60 days, Altini). A night without data breaks the line. */
function HrvNights({ data }: { data: DashboardData }) {
  const nights = data.recovery.slice(-NIGHTS);
  const h = data.status.hrv;
  const range = h.low !== null && h.high !== null ? [Math.exp(h.low), Math.exp(h.high)] : null;
  const known = nights.flatMap((n) => (n.rmssd !== null ? [n.rmssd] : []));
  const last = known.length ? known[known.length - 1] : null;
  if (known.length < 2) return <p className="mt-2 text-sm text-muted">Servono almeno due notti con l&apos;HRV.</p>;
  const lo = Math.min(...known, ...(range ?? [])) - 4;
  const hi = Math.max(...known, ...(range ?? [])) + 4;
  const X = (i: number) => 6 + (i / Math.max(1, nights.length - 1)) * 288;
  const Y = (v: number) => 96 - ((v - lo) / (hi - lo)) * 92;
  const lines: string[][] = [[]];
  nights.forEach((n, i) => (n.rmssd === null ? lines.push([]) : lines[lines.length - 1].push(`${X(i).toFixed(1)},${Y(n.rmssd).toFixed(1)}`)));
  const at = nights.findLastIndex((n) => n.rmssd !== null);
  return (
    <svg
      viewBox="0 0 300 100"
      className="mt-2 block w-full"
      role="img"
      aria-label={`HRV delle ultime ${NIGHTS} notti: da ${Math.round(Math.min(...known))} a ${Math.round(Math.max(...known))} ms, l'ultima ${Math.round(last!)}`}
    >
      {range && <rect x={0} width={300} y={Y(range[1])} height={Y(range[0]) - Y(range[1])} rx={4} fill="var(--hrv)" opacity={0.2} />}
      {lines.map((p, i) => (p.length ? <polyline key={i} points={p.join(" ")} fill="none" stroke="var(--hrv-ink)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" /> : null))}
      <circle cx={X(at)} cy={Y(last!)} r={4.5} fill="var(--hrv-ink)" />
    </svg>
  );
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="card flex min-h-12 items-center justify-between px-4 text-sm font-medium">
      {children}
      <IconChevronRight size={18} className="text-muted" aria-hidden />
    </Link>
  );
}

export function UnoForma() {
  return (
    <SectionPage id="oggi" title={<PageTitle>Forma</PageTitle>}>
      {(data) => {
        const { status } = data;
        const h = status.hrv;
        return (
          <div className="space-y-3">
            <Verdict status={status} />
            <section className="card p-4" aria-label="HRV delle ultime notti">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold">HRV, ultime {NIGHTS} notti</h2>
                {h.low !== null && h.high !== null && (
                  <span className="num shrink-0 text-[13px] text-muted">
                    normale {Math.round(Math.exp(h.low))}–{Math.round(Math.exp(h.high))} ms
                  </span>
                )}
              </div>
              <HrvNights data={data} />
            </section>
            <div className="grid grid-cols-3 gap-2">
              <Tile label="Fitness" value={fmt(status.ctl)} href="/analisi" />
              <Tile label="Fatica" value={fmt(status.atl)} href="/analisi" />
              <Tile label="Forma" value={fmt(status.tsb)} href="/analisi" />
            </div>
            {data.activities.length > 0 && (
              <section className="card p-4" aria-label="Ultime uscite">
                <h2 className="mb-1 text-[15px] font-semibold">Ultime uscite</h2>
                <RecentRides rows={data.activities.slice(0, 4)} />
              </section>
            )}
            <More href="/attivita">Tutte le uscite</More>
            <More href="/analisi">Analisi completa</More>
          </div>
        );
      }}
    </SectionPage>
  );
}
