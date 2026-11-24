import { brandVite } from "@ce/brand/build";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The UI gallery harness (harness/), used for development and the e2e checks. */
export default defineConfig({
  root: new URL("./harness", import.meta.url).pathname,
  plugins: [react(), tailwindcss(), brandVite()],
  server: { strictPort: true },
});
