/**
 * The API Worker's bindings (apps/api/wrangler.jsonc) and the plain variables
 * it reads. Binding names follow docs/infrastructure.md. Variable values are
 * set by a person in the Cloudflare dashboard, never in the repository.
 */
export interface WorkerBindings {
  /** D1: the product database, reached only through `@ce/db`. */
  DB: D1Database;
  /** R2: raw messages, cached pages and exports (docs/ARCHITECTURE.md, Data). */
  BLOBS: R2Bucket;
  /** KV: short-lived caches only (settings, sessions, OAuth state). */
  CACHE: KVNamespace;
  /** Analytics Engine: handler and request metrics (F-006). */
  METRICS: AnalyticsEngineDataset;
  /** Topic queues of F-005. T-009 maps topics to these in `src/events/queues.ts`. */
  QUEUE_MAIL: Queue;
  QUEUE_AI: Queue;
  QUEUE_SEND: Queue;
  QUEUE_RESEARCH: Queue;
  QUEUE_TRACKING: Queue;
  QUEUE_DELIVERY: Queue;
  QUEUE_SYSTEM: Queue;
}

/**
 * Plain variables read by the runtime config (`src/config/runtime-config.ts`).
 * All optional overrides (decision D-024): without them the API derives its
 * base URL from the request, takes the app origins from setup or derives
 * them, and reads BuildBase's ids from setup. One that is set but invalid
 * makes `/config.json` answer 503 naming it. The only required secret is
 * MASTER_KEY (docs/configuration.md).
 */
export interface WorkerVariables {
  /** Override of the API's own origin, for example https://coldmailer-api.zorli.workers.dev. */
  API_BASE_URL?: string;
  /** Override: comma-separated origins the app is served from, on the API's registrable domain. */
  APP_ORIGINS?: string;
  /** BuildBase organisation id (public), served until setup saves BuildBase's details. */
  BUILDBASE_ORG_ID?: string;
  /** BuildBase auth client id of the hosted sign-in page (public). */
  BUILDBASE_CLIENT_ID?: string;
}

export type WorkerEnv = WorkerBindings & WorkerVariables;

/** Names of the plain variables, for "not configured" answers. */
export const WORKER_VARIABLE_NAMES = Object.freeze([
  "API_BASE_URL",
  "APP_ORIGINS",
  "BUILDBASE_ORG_ID",
  "BUILDBASE_CLIENT_ID",
] as const satisfies readonly (keyof WorkerVariables)[]);
