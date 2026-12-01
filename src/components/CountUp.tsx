"use client";

// A number that climbs to its value (1 December 2026, «Animazioni più fluide»): only at the first opening of the day, so it
// greets the morning and is not a show at every visit. «7 h 20» or «63 ms»: the first number counts, the rest stays.
import { useEffect, useRef } from "react";

const KEY = "mascoach-countup-day";
const DURATION_MS = 900;
const today = () => new Date().toISOString().slice(0, 10);

let decided: boolean | null = null;

/** True once per day for the whole app start (every number of that first screen counts together). */
function countsToday(): boolean {
  if (decided !== null) return decided;
  try {
    decided = localStorage.getItem(KEY) !== today() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (decided) setTimeout(() => localStorage.setItem(KEY, today()), DURATION_MS);
  } catch {
    decided = false;
  }
  return decided;
}

export function CountUp({ text }: { text: string }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    const m = text.match(/^(−|-)?(\d+)([.,]\d+)?/);
    if (!node || !m || !countsToday()) return;
    const sign = m[1] ? -1 : 1;
    const target = Number(m[2] + (m[3] ?? "").replace(",", "."));
    const decimals = m[3] ? m[3].length - 1 : 0;
    const rest = text.slice(m[0].length);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / DURATION_MS);
      const v = target * (1 - Math.pow(1 - k, 3));
      node.textContent = (sign < 0 && v > 0 ? m[1] : "") + v.toFixed(decimals).replace(".", ",") + rest;
      if (k < 1) raf = requestAnimationFrame(tick);
      else node.textContent = text;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      node.textContent = text;
    };
  }, [text]);
  return <span ref={el}>{text}</span>;
}
