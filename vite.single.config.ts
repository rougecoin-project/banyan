import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
// Builds the app as one self-contained HTML file (used for shareable previews): dist-single/app/index.html.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { outDir: "dist-single", rollupOptions: { input: resolve(import.meta.dirname, "app/index.html") } },
});
