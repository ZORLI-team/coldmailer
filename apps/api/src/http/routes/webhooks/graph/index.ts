/**
 * Microsoft Graph's webhooks (F-044): `POST /v1/webhooks/graph/{channel}`,
 * registered in `src/http/routes/index.ts`, and the subscription keeper,
 * a job of `src/cron/index.ts`. The OAuth callback path remembers the API's
 * address for the keeper (`rememberApiBaseMiddleware`).
 */
import type { ApiRoute } from "../../../registry.ts";
import { receiveGraphNotificationRoute } from "./receive.ts";

export { rememberApiBase, rememberApiBaseMiddleware } from "./base-url.ts";
export { keepGraphSubscriptionsJob } from "./job.ts";
export { GRAPH_WEBHOOK_PREFIX, keepGraphSubscriptions, type KeeperSummary } from "./keeper.ts";
export { GRAPH_WEBHOOK_ACTOR } from "./notify.ts";
export { setGraphWebhookOverrides, type GraphWebhookOverrides } from "./overrides.ts";

export const graphWebhookRoutes: readonly ApiRoute[] = [receiveGraphNotificationRoute];
