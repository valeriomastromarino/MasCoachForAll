"use client";

// Oggi of the single app (preview A): the verdict, today's session with its one action, three numbers.
import Link from "next/link";
import type { DashboardData } from "@/lib/dashboard";
import { Tile } from "../sections/OggiCompact";
import { fmt, fmtDuration } from "../format";
import { READINESS_SHARE } from "../sections/parts";
import { SectionPage } from "../sections/SectionPage";
import { TodayWorkout } from "../sections/TodayWorkout";

/** The verdict on the brand colour: the word, the bar along Recupero → Riduci → Pronto (a level, not a percentage), the advice. */
export function Verdict({ status }: { status: DashboardData["status"] }) {
  const r = status.readiness;
  return (
    <Link href="/analisi/recupero" className="press block rounded-[20px] px-4 py-3.5" style={{ background: "var(--brand)", color: "var(--on-brand)" }} aria-label={`${r.headline}: ${r.advice} Apri Recupero`}>
      <span className="block text-[24px] font-semibold leading-tight">{r.headline}</span>
      <span className="mt-2.5 block h-2 overflow-hidden rounded-full" style={{ background: "color-mix(in srgb, var(--on-brand) 28%, transparent)" }} aria-hidden>
        <span className="block h-full rounded-full" style={{ width: `${READINESS_SHARE[r.level] * 100}%`, background: "var(--on-brand)" }} />
      </span>
      <span className="mt-2 block text-sm leading-snug">{r.advice}</span>
    </Link>
  );
}

export function UnoOggi() {
  return (
    <SectionPage id="oggi" title={<h1 className="sr-only">Oggi</h1>}>
      {(data) => {
        const { status } = data;
        const hrv7 = status.hrv.baseline7 !== null ? Math.exp(status.hrv.baseline7) : null;
        return (
          <div className="space-y-3">
            <Verdict status={status} />
            <TodayWorkout data={data} compact />
            <div className="grid grid-cols-3 gap-2">
              <Tile label="Forma" value={fmt(status.tsb)} hint={status.formZone ?? undefined} href="/forma" />
              <Tile label="HRV 7 gg" value={fmt(hrv7, 0, " ms")} hint={status.hrv.status} href="/analisi/recupero" />
              <Tile label="Sonno" value={status.sleepHours !== null ? fmtDuration(status.sleepHours * 3600) : "–"} hint={status.sleepHours !== null ? "stanotte" : undefined} href="/analisi/recupero" />
            </div>
          </div>
        );
      }}
    </SectionPage>
  );
}
