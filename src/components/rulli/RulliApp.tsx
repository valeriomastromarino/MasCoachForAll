"use client";

// MasCoach Rulli (20 December 2026, «versione unita» chosen among the previews): a separate app for the trainer, synced with
// MasCoach through the Intervals calendar. Home of E (Piano / Libreria), category of A, the player of G on one page.
import { IconBike, IconHeart, IconHistory, IconPlayerPlayFilled, IconRefresh, IconUser } from "@tabler/icons-react";
import { useEffect } from "react";
import { isBikeSession, onTrainer } from "@/lib/calendar";
import { Logo } from "../brand/Logo";
import { refreshDashboard } from "../data/remote";
import { uploadPending } from "../player/upload";
import { Category } from "./Category";
import { reloadAll, useWeek } from "./data";
import { Home } from "./Home";
import { navigate, usePath } from "./nav";
import { Preferite, Profilo, Ride, Storico } from "./Other";

function TopBar() {
  return (
    <header className="flex items-center gap-2 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Logo size={20} />
      <span className="text-[15px] font-semibold tracking-tight">Rulli</span>
      <span className="flex-1" />
      <button
        type="button"
        aria-label="Aggiorna i dati"
        onClick={() => (reloadAll(), refreshDashboard())}
        className="flex h-11 w-11 items-center justify-center rounded-full"
        style={{ background: "var(--surface)", boxShadow: "var(--card-shadow)" }}
      >
        <IconRefresh size={18} aria-hidden />
      </button>
    </header>
  );
}

/** Today's session from MasCoach's plan (a trainer one first), or nothing. */
function useTodaySession(): string | null {
  const { data } = useWeek();
  if (!data) return null;
  const today = data.cal.workouts.filter((w) => w.date === data.today && isBikeSession(w) && w.blocks.length > 0);
  return (today.find(onTrainer) ?? today[0])?.id ?? null;
}

function BottomNav({ path }: { path: string }) {
  const todayId = useTodaySession();
  const tabs = [
    { to: "/", label: "Rulli", Icon: IconBike, on: path === "/" || path.startsWith("/libreria") },
    { to: "/storico", label: "Storico", Icon: IconHistory, on: path === "/storico" },
    null,
    { to: "/preferite", label: "Preferite", Icon: IconHeart, on: path === "/preferite" },
    { to: "/profilo", label: "Profilo", Icon: IconUser, on: path === "/profilo" },
  ];
  return (
    <nav
      aria-label="Sezioni"
      className="fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)]"
      style={{ background: "var(--surface)", borderColor: "var(--border)" }}
    >
      <ul className="mx-auto flex h-16 max-w-md items-center justify-around px-2">
        {tabs.map((t) =>
          t ? (
            <li key={t.to} className="flex-1">
              <button
                type="button"
                aria-current={t.on ? "page" : undefined}
                onClick={() => navigate(t.to)}
                className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[12px] font-medium"
                style={{ color: t.on ? "var(--accent-ink)" : "var(--muted)" }}
              >
                <t.Icon size={22} aria-hidden />
                {t.label}
              </button>
            </li>
          ) : (
            <li key="pedala" className="flex flex-1 justify-center">
              <button
                type="button"
                aria-label={todayId ? "Pedala: la seduta di oggi" : "Pedala: scegli una seduta"}
                onClick={() => navigate(todayId ? `/pedala/${todayId}` : "/libreria")}
                className="-mt-6 flex h-16 w-16 items-center justify-center rounded-full"
                style={{ background: "var(--brand)", color: "var(--on-brand)", boxShadow: "var(--tip-shadow)" }}
              >
                <IconPlayerPlayFilled size={26} aria-hidden />
              </button>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

function Screen({ path, profileExtra }: { path: string; profileExtra?: React.ReactNode }) {
  if (path === "/libreria") return <Home view="libreria" />;
  if (path.startsWith("/libreria/")) return <Category cls={path.slice("/libreria/".length)} />;
  if (path === "/storico") return <Storico />;
  if (path === "/preferite") return <Preferite />;
  if (path === "/profilo") return <Profilo extra={profileExtra} />;
  return <Home view="piano" />;
}

export function RulliApp({ header, profileExtra }: { header?: React.ReactNode; profileExtra?: React.ReactNode }) {
  const path = usePath();
  const riding = path.startsWith("/pedala/");
  useEffect(() => {
    if (!riding) window.scrollTo(0, 0);
  }, [path, riding]);
  // Sessions left on the device (interrupted, or recorded without network): sent at start and when the network is back.
  useEffect(() => {
    const retry = () => void uploadPending();
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);
  if (riding) return <Ride id={path.slice("/pedala/".length)} />;
  return (
    <div className="min-h-dvh">
      <TopBar />
      {header}
      <main id="contenuto" className="mx-auto w-full max-w-md px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-1">
        <Screen key={path} path={path} profileExtra={profileExtra} />
      </main>
      <BottomNav path={path} />
    </div>
  );
}
