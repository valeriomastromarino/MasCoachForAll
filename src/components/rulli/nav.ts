// Hash router of the Rulli app: #/, #/libreria, #/libreria/vo2, #/pedala/<id>, #/storico, #/preferite, #/profilo.
import { useSyncExternalStore } from "react";

function current(): string {
  const h = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  return h.startsWith("/") ? h : "/";
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, current, () => "/");
}

export function navigate(path: string) {
  window.location.hash = path;
}

/** Same page, another view (Piano ⇄ Libreria): no new entry for the Back button. */
export function replace(path: string) {
  window.location.replace(`#${path}`);
}

/** Back to where the user came from, or to `fallback` when the app was opened right there. */
export function back(fallback = "/") {
  if (window.history.length > 1) window.history.back();
  else replace(fallback);
}
