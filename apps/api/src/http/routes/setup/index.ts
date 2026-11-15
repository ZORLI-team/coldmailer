/**
 * First-run setup (F-009): `POST /v1/setup/verify` and `POST /v1/setup/buildbase`,
 * and the gate that answers 503 elsewhere until setup is done. Registered in
 * `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../registry.ts";
import { saveBuildBaseRoute } from "./buildbase.ts";
import { verifySetupRoute } from "./verify.ts";

export {
  OPEN_BEFORE_SETUP,
  SETUP_PREFIX,
  setSetupCheck,
  setupGate,
  type SetupCheck,
} from "./gate.ts";

export const setupRoutes: readonly ApiRoute[] = [verifySetupRoute, saveBuildBaseRoute];
