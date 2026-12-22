"use client";

// Today on the phone app, design D «Azione» (19 November 2026): the verdict in one line, then today's workout with
// «Pedala ora» (or the next one), wind, three numbers.
import Link from "next/link";
import type { DashboardData } from "@/lib/dashboard";
import { CountUp } from "../CountUp";
import { fmt, fmtDuration } from "../format";
import { ReadinessLine } from "./parts";
import { TodayWorkout } from "./TodayWorkout";
import { WindToday } from "./WindToday";

export function Tile({ label, value, hint, href }: { label: string; value: string; hint?: string; href: string }) {
  return (
    <Link href={href} className="card block min-h-16 px-3 py-2.5">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="num text-xl font-semibold leading-tight">
        <CountUp text={value} />
      </div>
      {hint && <div className="truncate text-[13px] text-muted">{hint}</div>}
    </Link>
  );
}

export function OggiCompact({ data }: { data: DashboardData }) {
  const { status } = data;
  const hrv7 = status.hrv.baseline7 !== null ? Math.exp(status.hrv.baseline7) : null;

  return (
    <div className="space-y-3">
      {/* The page's title for screen readers: on screen the verdict and the workout come first. */}
      <h1 className="sr-only">Oggi</h1>

      <ReadinessLine status={status} />

      <TodayWorkout data={data} compact />

      <WindToday today={data.today} />

      <div className="grid grid-cols-3 gap-2">
        <Tile label="Forma" value={fmt(status.tsb)} hint={status.formZone ?? undefined} href="/analisi" />
        <Tile label="HRV 7 gg" value={fmt(hrv7, 0, " ms")} hint={status.hrv.status} href="/analisi/recupero" />
        <Tile label="Sonno" value={status.sleepHours !== null ? fmtDuration(status.sleepHours * 3600) : "–"} hint={status.sleepHours !== null ? "stanotte" : undefined} href="/analisi/recupero" />
      </div>
    </div>
  );
}
