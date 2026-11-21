/** The webhook endpoints API (F-048), registered at `/v1/webhook-endpoints` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { listDeliveriesRoute, replayDeliveryRoute } from "./delivery-routes.ts";
import {
  addEndpointRoute,
  listEndpointsRoute,
  removeEndpointRoute,
  testEndpointRoute,
  updateEndpointRoute,
} from "./routes.ts";

export const webhookEndpointRoutes: readonly ApiRoute[] = [
  listEndpointsRoute,
  addEndpointRoute,
  updateEndpointRoute,
  removeEndpointRoute,
  testEndpointRoute,
  listDeliveriesRoute,
  replayDeliveryRoute,
];
