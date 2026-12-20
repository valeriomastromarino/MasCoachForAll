// Builds MasCoach as ONE self-contained HTML file that needs no server: `npm run build:file`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { standaloneAliases } from "./aliases";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  base: "./",
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: { alias: standaloneAliases },
  build: {
    outDir: path.resolve(here, "../dist-file"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
});
