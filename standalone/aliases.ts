// Aliases shared by the single-file builds (MasCoach in standalone/, MasCoach Rulli in standalone-rulli/): the Next.js
// pieces replaced for a file opened from disk, the key from the browser's storage, the /api/* code run inside the page.
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Alias } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "../src");

export const standaloneAliases: Alias[] = [
  // Next.js pieces replaced for a file opened from disk.
  { find: /^next\/link$/, replacement: path.resolve(here, "shims/next-link.tsx") },
  { find: /^next\/navigation$/, replacement: path.resolve(here, "shims/next-navigation.ts") },
  { find: /^next\/dynamic$/, replacement: path.resolve(here, "shims/next-dynamic.tsx") },
  // Key from the browser's storage, and the /api/* code run inside the page.
  { find: /^\.\/credentials$/, replacement: path.resolve(src, "lib/intervals/credentials.browser.ts") },
  { find: /^(\.\.\/data|\.)\/transport$/, replacement: path.resolve(src, "components/data/transport.browser.ts") },
  // Page changes without history entries: hash router instead of the address bar. Imported as "./…" from components/nav
  // or "../nav/…" from the other folders of components (the Piano page, 19 November 2026).
  { find: /^(\.\.\/nav|\.)\/replacePath$/, replacement: path.resolve(here, "replacePath.ts") },
  { find: /^(\.\.\/nav|\.)\/useCurrentPath$/, replacement: path.resolve(here, "useCurrentPath.ts") },
  { find: /^@\//, replacement: `${src}/` },
];
