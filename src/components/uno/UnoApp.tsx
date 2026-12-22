"use client";

// The single app (22 December 2026). Bar: Oggi · Allenamenti · Forma. Player: the one-page one of MasCoach Rulli.
// Everything else of MasCoach (Piano, Stagione, Coach, Uscite, Analisi, Test, Impostazioni…) opens from the menu at the top.
import Link from "next/link";
import { useEffect } from "react";
import {
  IconBike,
  IconCalendarEvent,
  IconCalendarStats,
  IconChartLine,
  IconHeart,
  IconHistory,
  IconHome,
  IconMessageChatbot,
  IconSettings,
  IconStopwatch,
  IconTrendingUp,
} from "@tabler/icons-react";
import { isApp } from "@/lib/native";
import { DEMO_WORKOUT_ID } from "@/lib/player/load";
import { installPressMemory } from "@/lib/sheetMotion";
import Archive from "../archive/Archive";
import { Logo } from "../brand/Logo";
import { BackPill, RefreshButton } from "../brand/TopBar";
import { IconTrainer } from "../brand/TrainerIcon";
import { useChartTouchDismiss } from "../chartTouch";
import { installErrorCapture } from "../data/errlog";
import { onRefresh } from "../data/remote";
import { refreshPlanned } from "../data/trainingData";
import { WidgetSync } from "../data/WidgetSync";
import { MenuButton, type MenuItem } from "../nav/Menu";
import { PageBoundary } from "../nav/PageBoundary";
import { isRidePath, pageLabel } from "../nav/tabs";
import { useCurrentPath } from "../nav/useCurrentPath";
import { uploadPending } from "../player/upload";
import RideView from "../ride/RideView";
import { Category } from "../rulli/Category";
import { reloadAll, reloadWeek } from "../rulli/data";
import { Home } from "../rulli/Home";
import { Preferite, Ride, Storico } from "../rulli/Other";
import Analisi from "../sections/Analisi";
import Coach from "../sections/Coach";
import { GuidedTestCard } from "../sections/GuidedTestCard";
import Piano from "../sections/Piano";
import { PageTitle } from "../sections/SectionPage";
import { libraryZone, rideId, type TabId, tabOf } from "./routes";
import { UnoForma } from "./UnoForma";
import { UnoOggi } from "./UnoOggi";

const TABS: { id: TabId; href: string; label: string; Icon: typeof IconHome }[] = [
  { id: "oggi", href: "/", label: "Oggi", Icon: IconHome },
  { id: "allenamenti", href: "/allenamenti", label: "Allenamenti", Icon: IconCalendarEvent },
  { id: "forma", href: "/forma", label: "Forma", Icon: IconTrendingUp },
];

/** What the three pages do not have: the rest of MasCoach and of MasCoach Rulli. */
const MENU: MenuItem[] = [
  { href: "/calendario", label: "Piano", Icon: IconCalendarEvent },
  { href: "/stagione", label: "Stagione", Icon: IconCalendarStats },
  { href: "/coach", label: "Coach", Icon: IconMessageChatbot },
  { href: "/attivita", label: "Uscite", Icon: IconBike },
  { href: "/analisi", label: "Analisi", Icon: IconChartLine },
  { href: "/test", label: "Test", Icon: IconStopwatch },
  { href: "/preferite", label: "Preferite", Icon: IconHeart },
  { href: "/storico", label: "Storico rulli", Icon: IconHistory },
  { href: `/rulli/${DEMO_WORKOUT_ID}`, label: "Prova rullo", Icon: IconTrainer },
  { href: "/impostazioni", label: "Impostazioni", Icon: IconSettings },
];

const EXTRA_LABEL: Record<string, string> = { "/preferite": "Preferite", "/storico": "Storico rulli" };

function Top({ path, tab }: { path: string; tab: TabId | null }) {
  const from = isRidePath(path) ? "questa uscita" : (EXTRA_LABEL[path] ?? pageLabel(path));
  return (
    <div className="mx-auto w-full max-w-xl shrink-0 px-4 pt-4">
      <div className="flex min-h-11 items-center justify-between gap-2">
        {tab ? (
          <Link href="/" aria-label="MasCoach, torna a Oggi" className="topbar-logo inline-flex min-h-11 shrink-0 items-center">
            <Logo />
          </Link>
        ) : (
          <BackPill from={from} />
        )}
        <div className="flex min-w-0 items-center gap-2">
          <RefreshButton />
          <MenuButton items={MENU} grid />
        </div>
      </div>
    </div>
  );
}

function Bar({ tab }: { tab: TabId | null }) {
  return (
    <nav aria-label="Sezioni" className="fixed inset-x-0 bottom-0 z-40" style={{ background: "var(--surface)", borderTop: "1px solid var(--border)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="mx-auto flex max-w-xl gap-1 px-2 py-1.5">
        {TABS.map(({ id, href, label, Icon }) => {
          const on = id === tab;
          return (
            <Link
              key={id}
              href={href}
              aria-current={on ? "page" : undefined}
              className="flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-1 rounded-2xl text-[13px] leading-none transition-colors"
              style={{ background: on ? "var(--accent-bg)" : undefined, color: on ? "var(--accent-ink)" : "var(--muted)", fontWeight: on ? 600 : 500 }}
            >
              <Icon size={24} stroke={on ? 2.1 : 1.7} aria-hidden />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** «Allenamenti»: what to ride (the week from the calendar) and the whole library, one tap apart. */
function Allenamenti({ view }: { view: "piano" | "libreria" }) {
  // The calendar may have changed in Piano, Stagione or the chat since the last visit.
  useEffect(() => reloadWeek(), []);
  return (
    <div className="mx-auto w-full max-w-xl space-y-3 px-4 py-4">
      <PageTitle>Allenamenti</PageTitle>
      <Home view={view} planPath="/allenamenti" planLabel="Da fare" upcoming />
    </div>
  );
}

function Screen({ path, settings }: { path: string; settings: React.ReactNode }) {
  const tab = tabOf(path);
  if (tab === "oggi") return <UnoOggi />;
  if (tab === "allenamenti") return <Allenamenti view={path === "/libreria" ? "libreria" : "piano"} />;
  if (tab === "forma") return <UnoForma />;
  const zone = libraryZone(path);
  if (zone) return <div className="mx-auto w-full max-w-xl px-4 py-4"><Category cls={zone} backLink={false} /></div>;
  if (path === "/preferite") return <div className="mx-auto w-full max-w-xl px-4 py-4"><Preferite /></div>;
  if (path === "/storico") return <div className="mx-auto w-full max-w-xl px-4 py-4"><Storico /></div>;
  if (path === "/calendario" || path === "/stagione") return <Piano />;
  if (path === "/coach") return <Coach />;
  if (isRidePath(path)) return <RideView />;
  if (path === "/attivita") return <Archive />;
  if (path === "/test") return <Archive section="test" initialFilter="test" intro={<GuidedTestCard />} />;
  if (path === "/analisi" || path.startsWith("/analisi/")) return <Analisi />;
  if (path === "/impostazioni") return settings;
  return <UnoOggi />;
}

export function UnoApp({ header, settings }: { header?: React.ReactNode; settings: React.ReactNode }) {
  const path = useCurrentPath();
  const ride = rideId(path);
  const tab = tabOf(path);
  useChartTouchDismiss();
  useEffect(() => {
    installErrorCapture();
    installPressMemory();
    document.documentElement.toggleAttribute("data-compact", true);
    // «Aggiorna dati» reads the week and the library of Allenamenti again too.
    return onRefresh(reloadAll);
  }, []);
  // Sessions left on the device (interrupted, or recorded without network): sent at start and when the network is back.
  useEffect(() => {
    const retry = () => void uploadPending();
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);
  // Back to the app after a while: the week may be another one.
  useEffect(() => {
    const seen = () => document.visibilityState === "visible" && reloadWeek();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  // A session put in the week from the library is today's session on Oggi too.
  useEffect(() => {
    if (tab === "oggi") refreshPlanned();
  }, [tab]);
  // Allenamenti keeps its place when the two views change; a page of the menu is one page with its own tabs.
  const page = tab ?? (path === "/calendario" || path === "/stagione" ? "piano" : path.startsWith("/analisi") ? "analisi" : path);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  if (ride)
    return (
      <PageBoundary key={path} name="Pedala">
        <Ride id={ride} activityLink />
      </PageBoundary>
    );
  const chat = path === "/coach";
  return (
    <>
      <div className={chat ? "fixed inset-0 flex flex-col pb-[var(--nav-h)]" : "flex min-h-dvh flex-col pb-[calc(var(--nav-h)+0.5rem)]"}>
        <Top path={path} tab={tab} />
        {header && !chat && <div className="mx-auto w-full max-w-xl">{header}</div>}
        <main id="contenuto" key={page} className="flex min-h-0 flex-1 flex-col" style={{ animation: "page-in 0.28s var(--ease-out)" }}>
          <PageBoundary key={page} name={pageLabel(path) || page}>
            <Screen path={path} settings={settings} />
          </PageBoundary>
        </main>
      </div>
      <Bar tab={tab} />
      {isApp() && <WidgetSync />}
    </>
  );
}
