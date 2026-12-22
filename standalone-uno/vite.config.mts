// Builds the single app (Oggi · Allenamenti · Forma, the rest in the menu) as ONE self-contained HTML file: `npm run build:uno` → dist-uno/.
// Same aliases as MasCoach's single file (standalone/aliases.mts): the code of src/ runs inside the page.
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { standaloneAliases } from "../standalone/aliases";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  base: "./",
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: { alias: [{ find: /^@\/lib\/compact$/, replacement: path.resolve(here, "compact.ts") }, ...standaloneAliases] },
  build: {
    outDir: path.resolve(here, "../dist-uno"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
});
