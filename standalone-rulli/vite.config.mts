// Builds MasCoach Rulli, the separate trainer app, as ONE self-contained HTML file: `npm run build:rulli` → dist-rulli/.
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
  resolve: { alias: standaloneAliases },
  build: {
    outDir: path.resolve(here, "../dist-rulli"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
});
