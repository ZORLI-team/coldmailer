/** The models API (F-026), registered at `/v1/models` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  removeInstanceModelProfileRoute,
  saveInstanceModelProfileRoute,
} from "./instance-routes.ts";
import {
  forgetInstanceModelKeyRoute,
  forgetModelKeyRoute,
  saveInstanceModelKeyRoute,
  saveModelKeyRoute,
} from "./key-routes.ts";
import {
  getModelsRoute,
  removeModelProfileRoute,
  saveModelProfileRoute,
} from "./workspace-routes.ts";

export { setModelsClock } from "./context.ts";

export const modelRoutes: readonly ApiRoute[] = [
  getModelsRoute,
  saveModelProfileRoute,
  removeModelProfileRoute,
  saveModelKeyRoute,
  forgetModelKeyRoute,
  saveInstanceModelProfileRoute,
  removeInstanceModelProfileRoute,
  saveInstanceModelKeyRoute,
  forgetInstanceModelKeyRoute,
];
