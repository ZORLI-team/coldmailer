/**
 * The App Worker (decision D-003): Workers static assets in single-page-app
 * mode serve the built app; this script runs first only for `/config.json`
 * (`assets.run_worker_first` in wrangler.jsonc), which it answers from the
 * optional API_BASE_URL variable or, without it, the sibling API Worker's
 * address (D-024). Every other path is a static file or, for an app route,
 * index.html (AC-F015-1).
 */
import { APP_CONFIG_PATH, appConfigAnswer } from "./app-config.ts";

export interface AppWorkerEnv {
  /** Optional override of the API's origin, for example https://coldmailer-api.zorli.workers.dev. */
  API_BASE_URL?: string;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

export default {
  fetch(request: Request, env: AppWorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === APP_CONFIG_PATH)
      return Promise.resolve(appConfigAnswer(env.API_BASE_URL, request.url));
    return env.ASSETS.fetch(request);
  },
};
