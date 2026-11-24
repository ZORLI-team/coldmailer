import { brandVite } from "@ce/brand/build";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { APP_CONFIG_PATH, appConfigAnswer } from "./worker/app-config.ts";

/** The local API that `pnpm dev` starts (apps/api, `wrangler dev`). */
const LOCAL_API = "http://localhost:8787";

/**
 * In development the Vite server answers `/config.json` as the App Worker
 * does, from API_BASE_URL in the shell (default: the local API).
 */
function appConfigInDev(): Plugin {
  return {
    name: "ce-app-config",
    configureServer(server) {
      server.middlewares.use(APP_CONFIG_PATH, (_request, response) => {
        const answer = appConfigAnswer(process.env["API_BASE_URL"] ?? LOCAL_API);
        response.statusCode = answer.status;
        answer.headers.forEach((value, name) => {
          response.setHeader(name, value);
        });
        void answer.text().then((body) => response.end(body));
      });
    },
  };
}

/** The app: a static build in dist/ (AC-F015-1), routes from src/routes/ (file routing). */
export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/route-tree.gen.ts",
      routeFileIgnorePattern: "^(components|queries\\.ts)$|\\.test\\.",
      quoteStyle: "double",
      semicolons: true,
    }),
    react(),
    tailwindcss(),
    appConfigInDev(),
    brandVite(),
  ],
  server: { port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: true },
});
