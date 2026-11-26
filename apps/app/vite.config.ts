import { PUSH_SERVICE_WORKER_SCRIPT } from "@buildbase/sdk";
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

/** Where BuildBase's push provider registers its service worker (its default). */
const PUSH_WORKER_PATH = "/push-sw.js";

/**
 * BuildBase's push service worker, from the SDK itself, as its docs ask (a
 * copy never picks up the SDK's fixes): served by the dev server and written
 * into every build. Without it the App Worker's single-page fallback answers
 * the registration with index.html, which browsers refuse.
 */
function pushServiceWorker(): Plugin {
  return {
    name: "ce-push-service-worker",
    configureServer(server) {
      server.middlewares.use(PUSH_WORKER_PATH, (_request, response) => {
        response.setHeader("Content-Type", "text/javascript");
        response.end(PUSH_SERVICE_WORKER_SCRIPT);
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: PUSH_WORKER_PATH.slice(1),
        source: PUSH_SERVICE_WORKER_SCRIPT,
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
    pushServiceWorker(),
    brandVite(),
  ],
  server: { port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: true },
});
