/** The API keys API (F-048), registered at `/v1/api-keys` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { createKeyRoute, listKeysRoute, revokeKeyRoute } from "./routes.ts";

export const apiKeyRoutes: readonly ApiRoute[] = [listKeysRoute, createKeyRoute, revokeKeyRoute];
