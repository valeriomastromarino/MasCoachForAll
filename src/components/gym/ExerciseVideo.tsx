"use client";

// The looped video of an exercise (real people: the bundled Your Move clips or the athlete's own), or a card to add one.
import { IconVideoPlus } from "@tabler/icons-react";
import { useRef, useState } from "react";
import type { GymExercise } from "@/lib/gym/exercises";
import { logError } from "../data/errlog";
import { MAX_VIDEO_MB, saveCustomVideo, useExerciseVideo } from "./store";

/** Button that picks a video from the phone (camera or gallery) and keeps it for this exercise. */
export function AddVideoButton({ ex, label = "Aggiungi il tuo video", className = "" }: { ex: GymExercise; label?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("video/")) return setMsg("Scegli un video.");
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) return setMsg(`Il video è troppo grande (più di ${MAX_VIDEO_MB} MB): tienilo corto, bastano 10 secondi.`);
    setMsg("Salvo il video…");
    const ok = await saveCustomVideo(ex.id, file);
    if (!ok) logError("palestra", `Video di ${ex.name} non salvato`, { level: "avviso" });
    setMsg(ok ? null : "Non riesco a salvare il video sul telefono (spazio pieno?).");
  };
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium ${className}`}
        style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}
        onClick={() => input.current?.click()}
      >
        <IconVideoPlus size={18} aria-hidden /> {label}
      </button>
      <input ref={input} type="file" accept="video/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
      {msg && <span className="text-[13px] text-muted" role="status">{msg}</span>}
    </span>
  );
}

export function ExerciseVideo({ ex, height, small = false }: { ex: GymExercise; height: string; small?: boolean }) {
  const { src, mine, ready } = useExerciseVideo(ex);
  const [broken, setBroken] = useState<string | null>(null);
  const box = "relative w-full overflow-hidden rounded-2xl";
  if (!ready && !src) return <div className={box} style={{ height, background: "var(--neutral-bg)" }} aria-hidden />;
  if (!src || broken === src) {
    if (small) return <div className={box} style={{ height, background: "var(--neutral-bg)" }} aria-hidden />;
    return (
      <div className={`${box} flex flex-col items-center justify-center gap-2 px-6 text-center`} style={{ height, background: "var(--accent-bg)" }}>
        <p className="text-sm font-medium" style={{ color: "var(--accent-ink)" }}>
          Per questo esercizio non c&apos;è ancora un video
        </p>
        <p className="text-[13px] text-muted">Fatti riprendere di lato per 10 secondi: resta sul telefono e gira in loop qui.</p>
        <AddVideoButton ex={ex} />
      </div>
    );
  }
  return (
    <div className={box} style={{ height, background: "var(--neutral-bg)" }}>
      <video
        key={src}
        src={src}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        aria-label={`Video: ${ex.name}`}
        className="h-full w-full object-contain"
        onError={() => setBroken(src)}
      />
      {!mine && !small && (
        <span className="absolute bottom-1.5 right-2 rounded-md px-1.5 text-[13px]" style={{ background: "var(--surface)", color: "var(--muted)" }}>
          Your Move
        </span>
      )}
    </div>
  );
}
