/**
 * The HTTP route registry (docs/ARCHITECTURE.md, Extension points). A feature
 * plugs in with one line: `register(api, "/v1/<feature>", featureRoutes)`.
 * Every route names a permission or `public`; `register` refuses any other.
 */
import { workerVariablesConfigSource, type RuntimeConfigSource } from "../../config/index.ts";
import { register } from "../registry.ts";
import type { Api } from "../types.ts";
import { deadLetterRoutes, eventRoutes } from "./events/index.ts";
import { platformRoutes } from "./platform/index.ts";
import { settingsRoutes } from "./settings/index.ts";

/** Where `/config.json` and CORS read the runtime config. T-012/T-013 point this at settings. */
export const runtimeConfigSource: RuntimeConfigSource = workerVariablesConfigSource;

export function registerRoutes(api: Api): void {
  register(api, "/", platformRoutes);
  register(api, "/v1/events", eventRoutes);
  register(api, "/v1/dead-letters", deadLetterRoutes);
  register(api, "/v1/settings", settingsRoutes);
}
