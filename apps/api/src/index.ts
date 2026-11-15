import { createApp } from "./http/index.ts";

/**
 * The API Worker (decision D-004): one Hono app built from the route registry
 * (`src/http/routes/index.ts`). Workflows and Durable Objects are exported
 * from here as they arrive (docs/ARCHITECTURE.md, Extension points).
 */
const app = createApp();

export default app;
