"use client";

// «Tendenze» in Analisi (1 December 2026, version A of docs/anteprime-novita-2026-12-01.html, chosen by the athlete):
// three cards, each with the answer on top and its chart under it. The numbers come from lib/trends.ts.
import { useMemo } from "react";
import {
  Area,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardData } from "@/lib/dashboard";
import { planFromToday } from "@/lib/training/season";
import { loadSeason } from "@/lib/training/seasonStore";
import {
  type CtlRow,
  ctlProjection,
  type CurveRow,
  curveCompare,
  DECOUPLING_OK,
  type DecouplingPoint,
  decouplingTrend,
} from "@/lib/trends";
import { axis, grid, Legend, margin, TipBox, type TipProps } from "../charts";
import { useLife } from "../data/trainingData";
import { fmt, fmtDay, fmtDuration, fmtSecsLabel } from "../format";
import { SectionPage } from "./SectionPage";

const dashCursor = { stroke: "var(--faint)", strokeDasharray: "3 3" };

function TrendCard({ kicker, headline, children }: { kicker: string; headline: string; children: React.ReactNode }) {
  return (
    <section className="card min-w-0 p-5">
      <p className="text-xs text-muted">{kicker}</p>
      <h2 className="mt-0.5 text-[15px] font-semibold leading-snug">{headline}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** «−4,2 punti da settembre», green when it is good news, red when it is not. */
function Delta({ good, children }: { good: boolean | null; children: React.ReactNode }) {
  const style =
    good === null
      ? { background: "var(--neutral-bg)", color: "var(--muted)" }
      : good
        ? { background: "var(--good-bg)", color: "var(--good-ink)" }
        : { background: "var(--critical-bg)", color: "var(--critical-ink)" };
  return (
    <span className="num rounded-full px-2 py-0.5 text-xs font-semibold" style={style}>
      {children}
    </span>
  );
}

const signed = (x: number, digits = 0, unit = "") => `${x > 0 ? "+" : x < 0 ? "−" : ""}${fmt(Math.abs(x), digits, unit)}`;
const monthName = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("it-IT", { month: "long" });

// ── 1. Base aerobica ────────────────────────────────────────────────────────────────────────────────

function DecTip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as DecouplingPoint;
  return (
    <TipBox
      title={`${fmtDay(p.date)} · ${p.name}`}
      rows={[
        { label: `Pw:HR (${fmtDuration(p.minutes * 60)})`, value: fmt(p.decoupling, 1, "%"), color: "var(--hrv)" },
        { label: "Media delle ultime 3", value: fmt(p.avg, 1, "%"), color: "var(--hrv-ink)" },
      ]}
    />
  );
}

function BaseCard({ data }: { data: DashboardData }) {
  const t = useMemo(() => decouplingTrend(data.efficiency), [data.efficiency]);
  // Steps of 5% from the lowest to the highest value, at least 0–10%.
  const min = Math.floor(Math.min(0, ...t.points.map((p) => p.decoupling)) / 5) * 5;
  const max = Math.ceil(Math.max(10, ...t.points.map((p) => p.decoupling)) / 5) * 5;
  const ticks = Array.from({ length: (max - min) / 5 + 1 }, (_, i) => min + i * 5);
  return (
    <TrendCard kicker="Base aerobica · uscite in Z2 di 2 ore o più" headline={t.headline}>
      {t.now !== null && (
        <div className="mb-2 flex flex-wrap items-baseline gap-2">
          <span className="num text-[26px] font-bold leading-none">{fmt(t.now, 1, "%")}</span>
          {t.then !== null && (
            <Delta good={t.verdict === "migliora" ? true : t.verdict === "peggiora" ? false : null}>
              {signed(t.now - t.then, 1)} punti da {monthName(t.points[0].date)}
            </Delta>
          )}
        </div>
      )}
      {t.points.length ? (
        <>
          <ResponsiveContainer width="100%" height={180}>
            <ComposedChart data={t.points} margin={margin}>
              {grid}
              <ReferenceArea y1={min} y2={DECOUPLING_OK} fill="var(--good)" fillOpacity={0.1} ifOverflow="hidden" />
              <XAxis dataKey="date" tickFormatter={fmtDay} minTickGap={40} {...axis} />
              <YAxis {...axis} domain={[min, max]} ticks={ticks} tickFormatter={(v) => `${fmt(v)}%`} />
              <Tooltip content={<DecTip />} cursor={dashCursor} />
              <Scatter dataKey="decoupling" fill="var(--hrv)" fillOpacity={0.55} isAnimationActive={false} />
              <Line type="monotone" dataKey="avg" stroke="var(--hrv-ink)" strokeWidth={2.2} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <Legend
            items={[
              { label: "Pw:HR di ogni uscita", color: "var(--hrv)", band: true },
              { label: "Media delle ultime 3", color: "var(--hrv-ink)" },
              { label: "Sotto il 5% = base solida", color: "color-mix(in srgb, var(--good) 18%, transparent)", band: true },
            ]}
          />
        </>
      ) : null}
      <p className="mt-1 text-xs text-muted">
        Quanto sale la FC a parità di potenza nella seconda metà delle uscite lunghe (dato di Intervals). Se scende, il cuore regge meglio le ore: la base migliora. Caldo, salite lunghe e poca acqua lo alzano.
        {t.skipped > 0 &&
          ` Lasciate fuori ${t.skipped === 1 ? "un'uscita troppo irregolare" : `${t.skipped} uscite troppo irregolari`} (sotto il −5% o sopra il 15%: salite, MTB, seconda metà più forte).`}
      </p>
    </TrendCard>
  );
}

// ── 2. Curva di potenza contro un anno fa ───────────────────────────────────────────────────────────

function CurveTip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as CurveRow;
  return (
    <TipBox
      title={`Migliori ${fmtSecsLabel(p.secs)}`}
      rows={[
        { label: "Ultimi 84 giorni", value: fmt(p.now, 0, " W"), color: "var(--brand)" },
        { label: "Un anno fa", value: fmt(p.yearAgo, 0, " W"), color: "var(--faint)" },
      ]}
    />
  );
}

function CurveCard({ data }: { data: DashboardData }) {
  const c = useMemo(() => curveCompare(data.mmp, data.mmpYearAgo ?? []), [data.mmp, data.mmpYearAgo]);
  return (
    <TrendCard kicker="Curva di potenza · ultimi 84 giorni contro gli stessi 84 di un anno fa" headline={c.headline}>
      {c.rows.length > 0 && (
        <div data-noswipe>
          <ResponsiveContainer width="100%" height={190}>
            <LineChart data={c.rows} margin={margin}>
              {grid}
              <XAxis
                dataKey="secs"
                type="number"
                scale="log"
                domain={[Math.max(1, c.rows[0].secs), c.rows.at(-1)!.secs]}
                ticks={[5, 60, 300, 1200, 3600].filter((s) => s >= c.rows[0].secs && s <= c.rows.at(-1)!.secs)}
                tickFormatter={fmtSecsLabel}
                {...axis}
              />
              <YAxis {...axis} scale="log" domain={["auto", "auto"]} tickFormatter={(v) => fmt(v)} />
              <Tooltip content={<CurveTip />} cursor={dashCursor} />
              {c.hasYearAgo && <Line type="monotone" dataKey="yearAgo" stroke="var(--faint)" strokeWidth={1.8} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />}
              <Line type="monotone" dataKey="now" stroke="var(--brand)" strokeWidth={2.4} dot={false} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <Legend
        items={[
          { label: "Ultimi 84 giorni", color: "var(--brand)" },
          ...(c.hasYearAgo ? [{ label: "Un anno fa", color: "var(--faint)", dashed: true }] : []),
        ]}
      />
      <div className="grid grid-cols-4 gap-1.5">
        {c.marks.map((m) => (
          <div key={m.secs} className="rounded-xl px-1 py-1.5 text-center" style={{ background: "var(--neutral-bg)" }}>
            <div className="text-xs text-muted">{m.label}</div>
            <div className="num text-sm font-semibold">{fmt(m.now, 0, " W")}</div>
            {m.delta !== null && (
              <div className="num text-xs font-semibold" style={{ color: m.delta > 0 ? "var(--good-ink)" : m.delta < 0 ? "var(--critical-ink)" : "var(--muted)" }}>
                {signed(m.delta, 0, " W")}
              </div>
            )}
          </div>
        ))}
      </div>
    </TrendCard>
  );
}

// ── 3. Fitness verso il picco ───────────────────────────────────────────────────────────────────────

function CtlTip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as CtlRow;
  const rows =
    p.done !== null
      ? [{ label: "Fitness", value: fmt(p.done), color: "var(--fitness)" }]
      : [
          { label: "Se tieni il piano", value: fmt(p.plan), color: "var(--fitness)" },
          { label: "Se salti 1 seduta su 5", value: fmt(p.band?.[0] ?? null), color: "var(--fitness-ink)" },
        ];
  return <TipBox title={p.done !== null ? fmtDay(p.date) : `Fine settimana · ${fmtDay(p.date)}`} rows={rows} />;
}

function CtlCard({ data }: { data: DashboardData }) {
  const life = useLife(data.today);
  const setup = useMemo(() => loadSeason(), []);
  const plan = useMemo(() => (setup ? planFromToday(setup, data.today, data.status.ctl, life) : null), [setup, data.today, data.status.ctl, life]);
  const p = useMemo(() => ctlProjection(data.pmc, plan, data.today, fmtDay, setup?.peak?.start), [data.pmc, plan, data.today, setup]);
  const win = plan?.peakWindow;
  const peakFrom = win ? p.rows.find((r) => r.date >= win.start)?.date : undefined;
  const peakTo = win ? [...p.rows].reverse().find((r) => r.date <= win.end)?.date : undefined;
  const kicker = p.peakStart ? `Fitness (CTL) · verso il picco · ${fmtDay(setup?.peak?.start ?? p.peakStart)}` : "Fitness (CTL) · le ultime 12 settimane e la Stagione";
  return (
    <TrendCard kicker={kicker} headline={p.headline}>
      {p.atPeak !== null && p.atPeakLow !== null && (
        <div className="mb-2 flex flex-wrap items-baseline gap-2">
          <span className="num text-[26px] font-bold leading-none">{p.atPeak}</span>
          <span className="text-xs text-muted">al picco · {p.atPeakLow} se salti una seduta su cinque</span>
        </div>
      )}
      <ResponsiveContainer width="100%" height={190}>
        <ComposedChart data={p.rows} margin={margin}>
          {grid}
          {peakFrom && peakTo && peakFrom < peakTo && (
            <ReferenceArea x1={peakFrom} x2={peakTo} fill="var(--accent-bg)" fillOpacity={0.7} label={{ value: "picco", fontSize: 10, fill: "var(--accent-ink)", position: "insideTopLeft" }} />
          )}
          <XAxis dataKey="date" tickFormatter={fmtDay} minTickGap={36} {...axis} />
          <YAxis {...axis} domain={["dataMin - 4", "dataMax + 4"]} tickFormatter={(v) => fmt(v)} />
          <Tooltip content={<CtlTip />} cursor={dashCursor} />
          {p.hasPlan && <Area dataKey="band" stroke="none" fill="var(--fitness)" fillOpacity={0.15} isAnimationActive={false} />}
          {p.hasPlan && <Line dataKey="plan" stroke="var(--fitness)" strokeWidth={1.8} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />}
          <Line dataKey="done" stroke="var(--fitness)" strokeWidth={2.4} dot={false} connectNulls isAnimationActive={false} />
          <ReferenceLine x={p.today} stroke="var(--faint)" strokeDasharray="2 3" label={{ value: "oggi", fontSize: 10, fill: "var(--faint)", position: "insideBottomRight" }} />
        </ComposedChart>
      </ResponsiveContainer>
      <Legend
        items={[
          { label: "Fatto", color: "var(--fitness)" },
          ...(p.hasPlan
            ? [
                { label: "Stagione", color: "var(--fitness)", dashed: true },
                { label: "Se salti 1 seduta su 5", color: "color-mix(in srgb, var(--fitness) 18%, transparent)", band: true },
              ]
            : []),
        ]}
      />
      <p className="mt-1 text-xs text-muted">
        {p.hasPlan
          ? "Il tratteggio segue i TSS settimanali della tua Stagione (le stesse settimane della pagina Stagione); la fascia mostra dove arrivi facendo l'80% del carico. Si ricalcola ogni giorno dal fitness vero."
          : "Con la Stagione impostata qui compare anche dove ti porta il piano fino al picco."}
      </p>
    </TrendCard>
  );
}

export default function Tendenze() {
  return (
    <SectionPage id="forma" heading={false}>
      {(data) => (
        <>
          <BaseCard data={data} />
          <CurveCard data={data} />
          <CtlCard data={data} />
        </>
      )}
    </SectionPage>
  );
}
