// A sheet that grows out of the card that was touched (1 December 2026, «Animazioni più fluide»): the last place pressed is
// remembered, and the sheet opens from there to its own place (FLIP with the Web Animations API). Without a recent press
// it slides up from the bottom. Nothing moves with «Riduci animazioni».

let last: { rect: DOMRect; at: number } | null = null;
let installed = false;

/** How long a press counts as the reason a sheet opened. */
const FRESH_MS = 700;
const SHEET_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

function remember(e: PointerEvent | KeyboardEvent) {
  const t = e.target instanceof Element ? e.target : null;
  const el = t?.closest(".card, [role='button'], button, a, li");
  if (el) last = { rect: el.getBoundingClientRect(), at: Date.now() };
}

export function installPressMemory(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("pointerdown", remember, { capture: true, passive: true });
  document.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " " ? remember(e) : undefined), { capture: true });
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Opens `sheet` (and fades in `veil`) from the card pressed a moment ago. */
export function animateSheetIn(sheet: HTMLElement | null, veil: HTMLElement | null): void {
  if (!sheet || reduced() || typeof sheet.animate !== "function") return;
  veil?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  const end = sheet.getBoundingClientRect();
  const from = last && Date.now() - last.at < FRESH_MS ? last.rect : null;
  last = null;
  const content = sheet.firstElementChild as HTMLElement | null;
  if (from && end.width > 0 && end.height > 0) {
    const dx = from.left - end.left;
    const dy = from.top - end.top;
    const sx = Math.max(0.2, from.width / end.width);
    const sy = Math.max(0.05, from.height / end.height);
    sheet.animate(
      [
        { transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.5 },
        { transformOrigin: "top left", transform: "none", opacity: 1 },
      ],
      { duration: 380, easing: SHEET_EASE },
    );
    content?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 380, easing: "ease-out" });
  } else {
    sheet.animate([{ transform: "translateY(48px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 340, easing: SHEET_EASE });
  }
}
