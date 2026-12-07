// The app's sections: one icon each in the side rail (desktop) and the bottom bar (phone).
// Icon colours follow the metric colours of the charts (power blue, heart pink, recovery teal…).
import {
  IconBarbell,
  IconBike,
  IconBolt,
  IconCalendarEvent,
  IconCalendarStats,
  IconHeart,
  IconHome,
  IconMessageChatbot,
  IconMoon,
  IconSettings,
  IconStopwatch,
  IconTrendingUp,
  type Icon,
} from "@tabler/icons-react";
import { IconTrainer } from "../brand/TrainerIcon";

export type SectionId =
  | "oggi"
  | "forma"
  | "stagione"
  | "potenza"
  | "cuore"
  | "recupero"
  | "uscite"
  | "test"
  | "allenamenti"
  | "rulli"
  | "palestra"
  | "coach"
  | "impostazioni";

export type Section = {
  id: SectionId;
  href: string;
  label: string;
  description: string;
  icon: Icon;
  color: string;
  /** Shown in the phone's bottom bar; the others live under "Altro". */
  primary?: boolean;
  /** Planned for a later phase: visible but marked as coming. */
  soon?: boolean;
};

export const SECTIONS: Section[] = [
  { id: "oggi", href: "/", label: "Oggi", description: "Stato di oggi e calendario di allenamenti e uscite", icon: IconHome, color: "var(--muted)", primary: true },
  { id: "forma", href: "/forma", label: "Forma", description: "Fitness, fatica, forma e carico pianificato", icon: IconTrendingUp, color: "var(--form-ink)", primary: true },
  { id: "stagione", href: "/stagione", label: "Stagione", description: "Piano settimana per settimana: fasi, picco di forma e ramp rate", icon: IconCalendarStats, color: "var(--fitness-ink)" },
  { id: "potenza", href: "/potenza", label: "Potenza", description: "FTP stimata, record, profilo, durability e zone", icon: IconBolt, color: "var(--fitness-ink)", primary: true },
  { id: "cuore", href: "/cuore", label: "Cuore", description: "Efficienza aerobica, Pw:HR e zone cardio", icon: IconHeart, color: "var(--rhr-ink)", primary: true },
  { id: "recupero", href: "/recupero", label: "Recupero", description: "HRV, FC a riposo, sonno e peso", icon: IconMoon, color: "var(--hrv-ink)", primary: true },
  { id: "uscite", href: "/attivita", label: "Uscite", description: "Archivio di tutte le attività", icon: IconBike, color: "var(--muted)" },
  { id: "test", href: "/test", label: "Test", description: "Test FTP e soglie", icon: IconStopwatch, color: "var(--fatigue-ink)" },
  { id: "rulli", href: "/rulli", label: "Rulli", description: "Allenamenti sui rulli: ERG, resistenza, cardio e DFA α1", icon: IconTrainer, color: "var(--fitness-ink)" },
  { id: "palestra", href: "/palestra", label: "Palestra", description: "Esercizi di forza guidati, con il video", icon: IconBarbell, color: "var(--accent-ink)" },
  { id: "coach", href: "/coach", label: "Coach", description: "Chiedi al coach: allenamento, piano, ferie, infortuni, analisi", icon: IconMessageChatbot, color: "var(--accent-ink)" },
  { id: "allenamenti", href: "/allenamenti", label: "Allenamenti", description: "Creazione allenamenti", icon: IconCalendarEvent, color: "var(--muted)", soon: true },
];

export const SETTINGS: Section = {
  id: "impostazioni",
  href: "/impostazioni",
  label: "Impostazioni",
  description: "Aspetto e collegamenti",
  icon: IconSettings,
  color: "var(--muted)",
};

export function sectionById(id: SectionId): Section {
  return id === "impostazioni" ? SETTINGS : SECTIONS.find((s) => s.id === id)!;
}

export function isActive(s: Section, pathname: string): boolean {
  return s.href === "/" ? pathname === "/" : pathname === s.href || pathname.startsWith(s.href + "/");
}
