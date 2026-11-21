import type { WorkerEnv } from "./config/env.ts";
import { handleScheduled } from "./cron/index.ts";
import { handleQueue } from "./events/index.ts";
import { routeByHost } from "./features/tracking-domains/index.ts";
import { createApp } from "./http/index.ts";

/**
 * The API Worker (decision D-004): one Hono app built from the route registry
 * (`src/http/routes/index.ts`), plus the queue consumers of the event bus
 * (`src/events/`) and the Cron Triggers (`src/cron/`). Workflows and Durable
 * Objects are exported from here as they arrive (docs/ARCHITECTURE.md,
 * Extension points). Every request passes the host router first (T-057):
 * tracking domains are served there, unknown custom hostnames refused.
 */
const app = createApp();
const apiFetch = app.fetch;

const worker = Object.assign(app, {
  fetch: (request: Request, env: WorkerEnv, context?: ExecutionContext) =>
    routeByHost(request, env, () => apiFetch(request, env, context)),
  queue: (batch: MessageBatch, env: WorkerEnv) => handleQueue(batch, env),
  scheduled: (controller: ScheduledController, env: WorkerEnv) => handleScheduled(controller, env),
}) satisfies ExportedHandler<WorkerEnv>;

export default worker;

// Durable Objects (docs/ARCHITECTURE.md, Extension points); bindings in wrangler.jsonc.
export { MailboxCoordinator } from "./objects/mailbox-coordinator/index.ts";
export { WorkspaceLive } from "./objects/workspace-live/index.ts";
// Agents (Agents SDK classes on Durable Objects, docs/ARCHITECTURE.md); bindings in wrangler.jsonc.
export { PersonaBuilder } from "./agents/persona-builder/index.ts";
// Workflows (docs/ARCHITECTURE.md, Extension points); bindings in wrangler.jsonc.
export { SequenceWorkflow } from "./workflows/sequence/index.ts";
export { ResearchWorkflow } from "./workflows/research/index.ts";
