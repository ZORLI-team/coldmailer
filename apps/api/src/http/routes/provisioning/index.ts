/**
 * Workspace provisioning's admin routes (T-078): `POST /v1/provisioning/backfill`.
 * Registered in `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../registry.ts";
import { backfillRoute } from "./backfill.ts";

export { PROVISIONING_BACKFILL } from "./backfill.ts";

export const provisioningRoutes: readonly ApiRoute[] = [backfillRoute];
