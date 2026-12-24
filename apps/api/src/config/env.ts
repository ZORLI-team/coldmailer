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
  /** Workers AI: only the deployed Worker has it (CR-051). */
  AI?: unknown;
  /** Rate limiters (T-063, CR-144), read through `rateLimiterOf`. */
  MCP_RATE_LIMITER?: RateLimit;
  API_RATE_LIMITER?: RateLimit;
  PUBLIC_RATE_LIMITER?: RateLimit;
  TASK_AGENT_RATE_LIMITER?: RateLimit;
}

/**
 * Every plain variable the API Worker reads. All optional overrides (decision
 * D-024): without them the API derives its base URL from the request, takes
 * the app origins from setup or derives them, and reads BuildBase's ids from
 * setup. One the runtime config reads (RUNTIME_CONFIG_VARIABLES) that is set
 * but invalid makes `/config.json` answer 503 naming it.
 */
export interface WorkerVariables {
  /** Override of the API's own origin, for example https://zorli-api.zorli.workers.dev. */
  API_BASE_URL?: string;
  /** Override: comma-separated origins the app is served from, on the API's registrable domain. */
  APP_ORIGINS?: string;
  /** BuildBase organisation id (public), served until setup saves BuildBase's details. */
  BUILDBASE_ORG_ID?: string;
  /** BuildBase auth client id of the hosted sign-in page (public). */
  BUILDBASE_CLIENT_ID?: string;
  /** Override: the only addresses and domains this server may mail (CR-139). */
  SEND_RECIPIENT_ALLOWLIST?: string;
}

/** The API Worker's secrets, by name only. MASTER_KEY is the one required value. */
export interface WorkerSecrets {
  /** Wraps the vault's data keys (F-008): 32 random bytes in base64. */
  MASTER_KEY?: string | undefined;
  /** Override of the one-time setup code (D-024), and the break-glass token (CR-117). */
  SETUP_TOKEN?: string | undefined;
}

export type WorkerEnv = WorkerBindings & WorkerVariables & WorkerSecrets;

/** The variables the runtime config reads, for "not configured" answers. */
export const RUNTIME_CONFIG_VARIABLES = Object.freeze([
  "API_BASE_URL",
  "APP_ORIGINS",
  "BUILDBASE_ORG_ID",
  "BUILDBASE_CLIENT_ID",
] as const satisfies readonly (keyof WorkerVariables)[]);

export type RuntimeConfigVariables = Required<
  Pick<WorkerVariables, (typeof RUNTIME_CONFIG_VARIABLES)[number]>
>;
