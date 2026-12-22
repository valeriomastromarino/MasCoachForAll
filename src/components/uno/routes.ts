// Addresses of the single app (22 December 2026, preview A «Tre pagine»): three pages in the bar, all the rest of MasCoach in the menu.
export type TabId = "oggi" | "allenamenti" | "forma";

/** The page of the bar an address belongs to; null = a page of the menu, a ride or a zone of the library. */
export function tabOf(path: string): TabId | null {
  if (path === "/" || path === "") return "oggi";
  if (path === "/allenamenti" || path === "/libreria" || path === "/rulli") return "allenamenti";
  if (path === "/forma") return "forma";
  return null;
}

/** The workout the player opens: `/rulli/<id>` (MasCoach's links, the widget) and `/pedala/<id>` (the library's) are the same. */
export function rideId(path: string): string | null {
  const m = path.match(/^\/(?:rulli|pedala)\/([^/]+)$/);
  return m ? m[1] : null;
}

/** Zone of the library opened from Allenamenti: `/libreria/vo2`. */
export function libraryZone(path: string): string | null {
  return path.match(/^\/libreria\/([^/]+)$/)?.[1] ?? null;
}
