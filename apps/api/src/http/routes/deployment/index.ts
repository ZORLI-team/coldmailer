/**
 * The deployment screen's routes (T-087): `GET /v1/deployment`,
 * `POST /v1/deployment/checks/{check}` and `PUT /v1/deployment/buildbase`.
 * The app addresses, the webhook secret, the billing mode and the
 * provisioning backfill keep their own routes. Registered in
 * `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../registry.ts";
import { saveDeploymentBuildBaseRoute } from "./buildbase.ts";
import { runDeploymentCheckRoute } from "./checks.ts";
import { readDeploymentRoute } from "./overview.ts";

export { setDeploymentClock } from "./checks.ts";

export const deploymentRoutes: readonly ApiRoute[] = [
  readDeploymentRoute,
  runDeploymentCheckRoute,
  saveDeploymentBuildBaseRoute,
];
