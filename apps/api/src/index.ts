import { Hono } from "hono";
import { spikeApp } from "./spike/index.ts";

/**
 * The API Worker (decision D-004). T-008 replaces this with the route
 * registry, middleware, health, config and OpenAPI; until then it serves the
 * T-004 spike only (docs/spikes/sdk-on-workers.md).
 */
const app = new Hono();
app.route("/", spikeApp());

export default app;
