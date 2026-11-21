/**
 * BuildBase's webhooks (F-012): `POST /v1/webhooks/buildbase` and
 * `PUT /v1/webhooks/buildbase/secret`. Registered in `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../../registry.ts";
import { receiveBuildBaseWebhookRoute } from "./receive.ts";
import { saveWebhookSecretRoute } from "./secret.ts";

export { WEBHOOK_SECRET_UPDATE } from "./secret.ts";

export const buildBaseWebhookRoutes: readonly ApiRoute[] = [
  receiveBuildBaseWebhookRoute,
  saveWebhookSecretRoute,
];
