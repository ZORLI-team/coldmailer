/**
 * First-run setup (F-009, D-024): `GET /v1/setup/status`, `POST
 * /v1/setup/verify`, `POST /v1/setup/buildbase` and `PUT
 * /v1/setup/app-origins`, and the gate that answers 503 elsewhere until setup
 * is done. Registered in `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../registry.ts";
import { saveAppOriginsRoute } from "./app-origins.ts";
import { saveBuildBaseRoute } from "./buildbase.ts";
import { setupStatusRoute } from "./status.ts";
import { verifySetupRoute } from "./verify.ts";

export {
  OPEN_BEFORE_SETUP,
  SETUP_PREFIX,
  setSetupCheck,
  setupGate,
  type SetupCheck,
} from "./gate.ts";

export {
  clearSetupClaim,
  readSetupClaim,
  SETUP_CLAIM_COOKIE,
  setSetupClaim,
} from "./claim-cookie.ts";

export const setupRoutes: readonly ApiRoute[] = [
  setupStatusRoute,
  verifySetupRoute,
  saveBuildBaseRoute,
  saveAppOriginsRoute,
];
